import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { and, eq } from "drizzle-orm";
import {
  backgroundJobs,
  connectorIngestions,
  dataConnections,
  datasets,
} from "../../db/schema";
import { getDb } from "../../api/queries/connection";
import {
  assertSafeConnectorUrl,
  scheduleDueConnectors,
  validateConnectorConfiguration,
} from "../../api/services/connectors";

const API = "http://localhost:3000/api";
const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const password = "NexusOS-Connector-Test!";
const testCredential = "connector-test-secret-do-not-return";

interface Tenant {
  token: string;
  organizationId: string;
  workspaceId: string;
}
interface Envelope<T> { result: { data: { json: T } } }

async function callTrpc<T>(tenant: Tenant, procedure: string, input?: unknown, method: "query" | "mutation" = "query"): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${tenant.token}`,
    "X-Organization-Id": tenant.organizationId,
  };
  const url = `${API}/trpc/${procedure}`;
  const response = method === "query"
    ? await fetch(`${url}${input === undefined ? "" : `?input=${encodeURIComponent(JSON.stringify({ json: input }))}`}`, { headers })
    : await fetch(url, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ json: input }),
    });
  if (response.status !== 200) throw new Error(`${procedure} returned ${response.status}: ${await response.text()}`);
  const body = await response.json() as Envelope<T>;
  return body.result.data.json;
}

async function registerTenant(): Promise<Tenant> {
  const email = `connectors-${runId}@example.com`;
  const registration = await fetch(`${API}/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name: "Connector Test", organizationName: `Connectors ${runId}` }),
  });
  expect(registration.status).toBe(201);
  const registered = await registration.json() as { organization: { organizationId: string; workspaceId: string } };
  const login = await fetch(`${API}/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  expect(login.status).toBe(200);
  const session = await login.json() as { session: { token: string } };
  return { token: session.session.token, ...registered.organization };
}

async function waitFor<T>(read: () => Promise<T>, predicate: (value: T) => boolean) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const value = await read();
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return read();
}

describe("connector security validation", () => {
  it("rejects public secrets, unsafe SQL identifiers, and private URLs", async () => {
    expect(() => validateConnectorConfiguration("rest_api", { url: "https://example.com", password: "no" }))
      .toThrow("encrypted credentials");
    expect(() => validateConnectorConfiguration("mysql", {
      host: "db.example.com", database: "reporting", table: "events; DROP TABLE events",
    })).toThrow("identifier");
    await expect(assertSafeConnectorUrl("http://127.0.0.1:8080/private", { allowPrivate: false }))
      .rejects.toThrow("blocked");
    await expect(assertSafeConnectorUrl("file:///etc/passwd", { allowPrivate: true }))
      .rejects.toThrow("HTTP(S)");
  });
});

describe.skipIf(!runIntegration).sequential("live external connector ingestion", () => {
  let tenant: Tenant;
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    process.env.CONNECTOR_ALLOW_PRIVATE_NETWORK = "true";
    server = createServer((request, response) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (url.pathname === "/paged") {
        if (request.headers.authorization !== `Bearer ${testCredential}`) {
          response.writeHead(401).end(); return;
        }
        const page = Number(url.searchParams.get("page") || 1);
        const rows = page === 1
          ? [{ id: 1, name: "alpha" }, { id: 2, name: "beta" }]
          : [{ id: 3, name: "gamma" }];
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ items: rows, next: page === 1 }));
        return;
      }
      if (url.pathname === "/incremental") {
        if (request.headers.authorization !== `Bearer ${testCredential}`) {
          response.writeHead(401).end(); return;
        }
        const since = Number(url.searchParams.get("since") || 0);
        const page = Number(url.searchParams.get("page") || 1);
        const pageSize = Number(url.searchParams.get("pageSize") || 100);
        const allRows = [
          { id: 1, name: "alpha" }, { id: 2, name: "beta" }, { id: 3, name: "gamma" },
          { id: 4, name: "delta", extra: "new-column" },
        ].filter((row) => row.id > since);
        const start = (page - 1) * pageSize;
        const rows = allRows.slice(start, start + pageSize);
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ items: rows, next: start + pageSize < allRows.length }));
        return;
      }
      if (url.pathname === "/invalid") { response.end("not-json"); return; }
      if (url.pathname === "/large") { response.end("x".repeat(5 * 1024 * 1024 + 100)); return; }
      if (url.pathname === "/slow") { setTimeout(() => response.end(JSON.stringify([])), 1_500); return; }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind");
    origin = `http://127.0.0.1:${address.port}`;
    tenant = await registerTenant();
  }, 30_000);

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  it("encrypts credentials and ingests paginated REST data with durable snapshots", async () => {
    const created = await callTrpc<{ id: string }>(tenant, "data.createConnection", {
      name: "Paginated REST", type: "rest_api",
      config: {
        url: `${origin}/incremental`, dataPath: "items", pagination: "page", pageSize: 3,
        nextPath: "next", incrementalParam: "since", incrementalValuePath: "id", recordKeyPath: "id",
      },
      credentials: { bearerToken: testCredential },
      organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const listed = await callTrpc<Array<{ id: string; credentials?: string }>>(tenant, "data.connections", {
      organizationId: tenant.organizationId,
    });
    expect(JSON.stringify(listed)).not.toContain(testCredential);
    expect(listed[0].credentials).toBeUndefined();
    const [stored] = await getDb().select().from(dataConnections).where(eq(dataConnections.id, created.id)).limit(1);
    expect(stored.credentials).toBeTruthy();
    expect(stored.credentials).not.toContain(testCredential);
    expect(stored.credentials?.startsWith("v1.")).toBe(true);

    const validation = await callTrpc<{ success: boolean; sampleRowCount: number }>(tenant, "data.testConnection", { id: created.id }, "mutation");
    expect(validation.success).toBe(true);
    expect(validation.sampleRowCount).toBe(1);
    const dataset = await callTrpc<{ id: string }>(tenant, "data.createDataset", {
      name: "REST events", sourceType: "connection", sourceId: created.id,
      organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const key = `rest-full-${runId}`;
    const queued = await callTrpc<{ ingestion: { id: string }; created: boolean }>(tenant, "data.refreshConnection", {
      id: created.id, datasetId: dataset.id, mode: "full", idempotencyKey: key,
    }, "mutation");
    const replay = await callTrpc<{ ingestion: { id: string }; created: boolean }>(tenant, "data.refreshConnection", {
      id: created.id, datasetId: dataset.id, mode: "full", idempotencyKey: key,
    }, "mutation");
    expect(replay.ingestion.id).toBe(queued.ingestion.id);
    expect(replay.created).toBe(false);
    const ingestion = await waitFor(
      () => getDb().select().from(connectorIngestions).where(eq(connectorIngestions.id, queued.ingestion.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "succeeded",
    );
    expect(ingestion.status).toBe("succeeded");
    expect(ingestion.rowCount).toBe(4);
    expect(ingestion.pageCount).toBe(2);
    expect(ingestion.checkpoint?.value).toBe(4);
    const preview = await callTrpc<{ rows: Array<{ data: { id: number } }> }>(tenant, "data.datasetPreview", { id: dataset.id });
    expect(preview.rows.map((row) => row.data.id)).toEqual([1, 2, 3, 4]);
    expect(JSON.stringify(preview)).not.toContain(testCredential);
    const versions = await callTrpc<Array<{ version: number; rowCount: number }>>(tenant, "data.datasetVersions", { id: dataset.id });
    expect(versions).toHaveLength(1);
    expect(versions[0].version).toBe(2);
  }, 30_000);

  it("combines incremental snapshots and records schema drift and schedule deduplication", async () => {
    const [connection] = await getDb().select().from(dataConnections).where(and(
      eq(dataConnections.organizationId, tenant.organizationId), eq(dataConnections.name, "Paginated REST"),
    )).limit(1);
    const [dataset] = await getDb().select().from(datasets).where(and(
      eq(datasets.organizationId, tenant.organizationId), eq(datasets.name, "REST events"),
    )).limit(1);
    const queued = await callTrpc<{ ingestion: { id: string } }>(tenant, "data.refreshConnection", {
      id: connection.id, datasetId: dataset.id, mode: "incremental",
    }, "mutation");
    const ingestion = await waitFor(
      () => getDb().select().from(connectorIngestions).where(eq(connectorIngestions.id, queued.ingestion.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "succeeded",
    );
    expect(ingestion.status).toBe("succeeded");
    expect(ingestion.rowCount).toBe(4);
    expect(ingestion.schemaDrift?.added).toEqual([]);
    const versions = await callTrpc<Array<{ version: number; mode: string }>>(tenant, "data.datasetVersions", { id: dataset.id });
    expect(versions[0].mode).toBe("incremental");
    expect(versions).toHaveLength(2);

    await callTrpc(tenant, "data.updateConnection", {
      id: connection.id, refreshSchedule: "* * * * *", refreshEnabled: true,
    }, "mutation");
    const now = new Date("2026-12-31T12:00:30.000Z");
    await scheduleDueConnectors(now);
    await scheduleDueConnectors(now);
    await callTrpc(tenant, "data.updateConnection", { id: connection.id, refreshEnabled: false }, "mutation");
    const scheduled = await getDb().select().from(connectorIngestions).where(and(
      eq(connectorIngestions.connectionId, connection.id), eq(connectorIngestions.trigger, "scheduled"),
    ));
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].idempotencyKey).toContain("2026-12-31T12:00:00.000Z");
  }, 30_000);

  it("reads MariaDB through a constrained read-only connector with schema discovery", async () => {
    const database = new URL(process.env.DATABASE_URL!);
    const created = await callTrpc<{ id: string }>(tenant, "data.createConnection", {
      name: "Disposable SQL", type: "mysql",
      config: {
        host: database.hostname, port: Number(database.port), database: database.pathname.slice(1),
        table: "products", columns: ["id", "name", "sku"], timeoutMs: 5_000,
      },
      credentials: { username: decodeURIComponent(database.username), password: decodeURIComponent(database.password) },
      organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const validation = await callTrpc<{
      success: boolean; discovery: { tables: unknown[]; columns: unknown[] } | null;
    }>(tenant, "data.testConnection", { id: created.id }, "mutation");
    expect(validation.success).toBe(true);
    expect(validation.discovery?.columns.length).toBeGreaterThan(0);
    const dataset = await callTrpc<{ id: string }>(tenant, "data.createDataset", {
      name: "SQL products", sourceType: "connection", sourceId: created.id,
      organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const queued = await callTrpc<{ ingestion: { id: string } }>(tenant, "data.refreshConnection", {
      id: created.id, datasetId: dataset.id, mode: "full",
    }, "mutation");
    const ingestion = await waitFor(
      () => getDb().select().from(connectorIngestions).where(eq(connectorIngestions.id, queued.ingestion.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "succeeded",
    );
    expect(ingestion.status).toBe("succeeded");
    expect(ingestion.columnCount).toBe(3);
    const preview = await callTrpc<{ rows: Array<{ data: Record<string, unknown> }> }>(tenant, "data.datasetPreview", { id: dataset.id, limit: 1 });
    expect(Object.keys(preview.rows[0]?.data || {}).sort()).toEqual(["id", "name", "sku"]);
  }, 30_000);

  it("tracks failed ingestion without exposing credentials or discarding good snapshots", async () => {
    const created = await callTrpc<{ id: string }>(tenant, "data.createConnection", {
      name: "Invalid REST", type: "rest_api", config: { url: `${origin}/invalid` },
      credentials: { bearerToken: testCredential }, organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const dataset = await callTrpc<{ id: string }>(tenant, "data.createDataset", {
      name: "Failed REST", sourceType: "connection", sourceId: created.id,
      organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
    }, "mutation");
    const queued = await callTrpc<{ ingestion: { id: string } }>(tenant, "data.refreshConnection", {
      id: created.id, datasetId: dataset.id, mode: "full",
    }, "mutation");
    const failed = await waitFor(
      () => getDb().select().from(connectorIngestions).where(eq(connectorIngestions.id, queued.ingestion.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "failed",
    );
    expect(failed.status).toBe("failed");
    expect(failed.error).toContain("invalid JSON");
    expect(JSON.stringify(failed)).not.toContain(testCredential);
    const history = await callTrpc<Array<{ id: string; status: string }>>(tenant, "data.ingestionHistory", { connectionId: created.id });
    expect(history.find((item) => item.id === failed.id)?.status).toBe("failed");
    const [job] = await getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, failed.jobId!)).limit(1);
    expect(["queued", "running", "dead_letter"]).toContain(job.status);
  }, 30_000);

  it("enforces response-size and timeout limits during connection validation", async () => {
    for (const [name, path, timeoutMs] of [["Oversized REST", "large", 2_000], ["Slow REST", "slow", 250]] as const) {
      const created = await callTrpc<{ id: string }>(tenant, "data.createConnection", {
        name, type: "rest_api", config: { url: `${origin}/${path}`, timeoutMs },
        organizationId: tenant.organizationId, workspaceId: tenant.workspaceId,
      }, "mutation");
      const result = await callTrpc<{ success: boolean; message: string }>(tenant, "data.testConnection", { id: created.id }, "mutation");
      expect(result.success).toBe(false);
      expect(result.message).toMatch(name === "Oversized REST" ? /5 MiB/ : /timed out/);
    }
  }, 30_000);
});
