import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { eq } from "drizzle-orm";
import { notificationEvents } from "../../db/schema";
import { getDb } from "../../api/queries/connection";

const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const password = "NexusOS-Realtime-Test!";

type Tenant = { token: string; userId: string; organizationId: string };
type StreamEvent = { id: string; data: { id: string; title: string; userId: string } };
type Envelope<T> = { result: { data: { json: T } } };

async function register(label: string): Promise<Tenant> {
  const email = `${label}-${runId}@example.com`;
  const registration = await fetch("http://localhost:3000/api/auth/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name: label, organizationName: `${label} ${runId}` }),
  });
  expect(registration.status).toBe(201);
  const registered = await registration.json() as { user: { id: string }; organization: { organizationId: string } };
  const login = await fetch("http://localhost:3000/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  expect(login.status).toBe(200);
  const session = await login.json() as { session: { token: string } };
  return { token: session.session.token, userId: registered.user.id, organizationId: registered.organization.organizationId };
}

async function createNotification(tenant: Tenant, title: string) {
  const response = await fetch("http://localhost:3000/api/trpc/notification.create", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tenant.token}`,
      "X-Organization-Id": tenant.organizationId,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ json: {
      userId: tenant.userId, organizationId: tenant.organizationId,
      type: "info", category: "test", title,
    } }),
  });
  expect(response.status).toBe(200);
  const body = await response.json() as Envelope<{ id: string }>;
  return body.result.data.json.id;
}

async function openStream(tenant: Tenant, lastEventId?: string) {
  const response = await fetch("http://localhost:3001/api/notifications/stream", {
    headers: {
      Authorization: `Bearer ${tenant.token}`,
      ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}),
    },
  });
  expect(response.status).toBe(200);
  if (!response.body) throw new Error("SSE response has no body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let readPromise: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  let closed = false;

  async function nextEvent(timeoutMs = 10_000): Promise<StreamEvent | null> {
    const deadline = Date.now() + timeoutMs;
    while (!closed && Date.now() < deadline) {
      const boundary = buffer.indexOf("\n\n");
      if (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const eventName = block.match(/^event: (.+)$/m)?.[1];
        if (eventName !== "notification") continue;
        const id = block.match(/^id: (.+)$/m)?.[1] || "";
        const data = block.match(/^data: (.+)$/m)?.[1];
        if (data) return { id, data: JSON.parse(data) as StreamEvent["data"] };
      }
      readPromise ??= reader.read();
      const remaining = Math.max(1, deadline - Date.now());
      const result = await Promise.race([
        readPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), remaining)),
      ]);
      if (!result) return null;
      readPromise = null;
      if (result.done) return null;
      buffer += decoder.decode(result.value, { stream: true }).replaceAll("\r\n", "\n");
    }
    return null;
  }

  return {
    nextEvent,
    close: async () => { closed = true; await reader.cancel().catch(() => undefined); },
  };
}

describe.skipIf(!runIntegration).sequential("shared multi-instance notification transport", () => {
  let secondInstance: ChildProcess;
  let tenantA: Tenant;
  let tenantB: Tenant;
  const streams: Array<Awaited<ReturnType<typeof openStream>>> = [];

  beforeAll(async () => {
    [tenantA, tenantB] = await Promise.all([register("realtime-a"), register("realtime-b")]);
    secondInstance = spawn(process.execPath, ["dist/boot.js"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PORT: "3001" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    secondInstance.stdout?.resume();
    secondInstance.stderr?.resume();
    let ready = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (secondInstance.exitCode !== null) throw new Error("Second server instance exited during startup");
      try {
        const health = await fetch("http://localhost:3001/api/health");
        if (health.ok) { ready = true; break; }
      } catch { /* Server is still starting. */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(ready).toBe(true);
  }, 30_000);

  afterAll(async () => {
    await Promise.all(streams.map((stream) => stream.close()));
    if (secondInstance && secondInstance.exitCode === null) {
      secondInstance.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2_000);
        secondInstance.once("exit", () => { clearTimeout(timer); resolve(); });
      });
    }
  });

  it("delivers from instance A to instance B and replays after reconnect", async () => {
    const firstStream = await openStream(tenantA);
    streams.push(firstStream);
    const firstId = await createNotification(tenantA, `Shared event ${runId}`);
    const first = await firstStream.nextEvent();
    expect(first?.data.id).toBe(firstId);
    expect(first?.data.userId).toBe(tenantA.userId);
    expect(Number(first?.id)).toBeGreaterThan(0);
    await firstStream.close();

    const secondId = await createNotification(tenantA, `Replay event ${runId}`);
    const resumed = await openStream(tenantA, first!.id);
    streams.push(resumed);
    const replayed = await resumed.nextEvent();
    expect(replayed?.data.id).toBe(secondId);
    expect(Number(replayed?.id)).toBeGreaterThan(Number(first!.id));
    const [outbox] = await getDb().select().from(notificationEvents).where(eq(notificationEvents.notificationId, secondId)).limit(1);
    expect(outbox.userId).toBe(tenantA.userId);
    expect(outbox.organizationId).toBe(tenantA.organizationId);
    expect(outbox.payload).toMatchObject({ id: secondId, title: `Replay event ${runId}` });
  }, 30_000);

  it("does not deliver another user or organization's events", async () => {
    const streamB = await openStream(tenantB);
    streams.push(streamB);
    await createNotification(tenantA, `Private A event ${runId}`);
    expect(await streamB.nextEvent(1_500)).toBeNull();
    const expected = await createNotification(tenantB, `Private B event ${runId}`);
    const received = await streamB.nextEvent();
    expect(received?.data.id).toBe(expected);
    expect(received?.data.userId).toBe(tenantB.userId);
  }, 30_000);
});
