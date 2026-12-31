import { beforeAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { eq } from "drizzle-orm";
import { sessions } from "../../db/schema";

const API = "http://localhost:3000/api";
const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const password = "NexusOS-Test-Password!";

interface RegistrationResponse {
  user: { id: string; email: string };
  organization: { organizationId: string; workspaceId: string };
}

interface LoginResponse {
  user: { id: string; email: string };
  session: { token: string };
}

interface MeResponse {
  user: { id: string; email: string } | null;
  organizationId: string | null;
  workspaceId: string | null;
  workspaces: Array<{ id: string }>;
}

async function responseJson<T>(response: Response): Promise<T> {
  return await response.json() as T;
}

async function register(email: string, name: string, organizationName: string) {
  const response = await fetch(`${API}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name, organizationName }),
  });
  expect(response.status).toBe(201);
  return responseJson<RegistrationResponse>(response);
}

async function login(email: string) {
  const response = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const body = await responseJson<LoginResponse>(response);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  expect(cookie).toBeTruthy();
  return { ...body, cookie: cookie! };
}

describe.skipIf(!runIntegration).sequential("live authentication and tenant context", () => {
  const emailA = `auth-a-${runId}@example.com`;
  const emailB = `auth-b-${runId}@example.com`;
  let registrationA: RegistrationResponse;
  let registrationB: RegistrationResponse;
  let sessionA: Awaited<ReturnType<typeof login>>;
  let sessionB: Awaited<ReturnType<typeof login>>;

  beforeAll(async () => {
    registrationA = await register(emailA, "Tenant A Owner", `Tenant A ${runId}`);
    registrationB = await register(emailB, "Tenant B Owner", `Tenant B ${runId}`);
    sessionA = await login(emailA);
    sessionB = await login(emailB);
  });

  it("rejects duplicate registration without exposing an internal error", async () => {
    const response = await fetch(`${API}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password, name: "Duplicate" }),
    });
    expect(response.status).toBe(409);
  });

  it("rejects an invalid password with an authentication response", async () => {
    const response = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password: "incorrect-password" }),
    });
    expect(response.status).toBe(401);
  });

  it("restores sessions through both cookies and bearer tokens", async () => {
    const cookieResponse = await fetch(`${API}/auth/me`, {
      headers: { Cookie: sessionA.cookie },
    });
    const bearerResponse = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${sessionA.session.token}` },
    });

    expect(cookieResponse.status).toBe(200);
    expect(bearerResponse.status).toBe(200);
    const cookieMe = await responseJson<MeResponse>(cookieResponse);
    const bearerMe = await responseJson<MeResponse>(bearerResponse);
    expect(cookieMe.user?.email).toBe(emailA);
    expect(bearerMe.user?.email).toBe(emailA);
    expect(cookieMe.organizationId).toBe(registrationA.organization.organizationId);
    expect(bearerMe.organizationId).toBe(registrationA.organization.organizationId);
  });

  it("treats invalid bearer sessions as signed out", async () => {
    const response = await fetch(`${API}/auth/me`, {
      headers: { Authorization: "Bearer invalid-session-token" },
    });
    expect(response.status).toBe(200);
    expect((await responseJson<MeResponse>(response)).user).toBeNull();
  });

  it("rejects expired bearer sessions", async () => {
    const expiringSession = await login(emailA);
    const pool = mysql.createPool(process.env.DATABASE_URL!);
    try {
      const db = drizzle(pool);
      await db.update(sessions)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(sessions.token, expiringSession.session.token));
    } finally {
      await pool.end();
    }

    const response = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${expiringSession.session.token}` },
    });
    expect(response.status).toBe(200);
    expect((await responseJson<MeResponse>(response)).user).toBeNull();
  });

  it("does not trust organization or workspace headers from another tenant", async () => {
    const response = await fetch(`${API}/auth/me`, {
      headers: {
        Authorization: `Bearer ${sessionA.session.token}`,
        "X-Organization-Id": registrationB.organization.organizationId,
        "X-Workspace-Id": registrationB.organization.workspaceId,
      },
    });
    expect(response.status).toBe(200);
    const me = await responseJson<MeResponse>(response);
    expect(me.organizationId).toBe(registrationA.organization.organizationId);
    expect(me.workspaceId).toBe(registrationA.organization.workspaceId);
    expect(me.workspaces.map((workspace) => workspace.id)).not.toContain(registrationB.organization.workspaceId);
  });

  it("forbids switching to an organization without membership", async () => {
    const response = await fetch(`${API}/auth/switch-org`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionA.session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ organizationId: registrationB.organization.organizationId }),
    });
    expect(response.status).toBe(403);
  });

  it("forbids switching to another tenant's workspace", async () => {
    const response = await fetch(`${API}/auth/switch-workspace`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionA.session.token}`,
        "X-Organization-Id": registrationA.organization.organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ workspaceId: registrationB.organization.workspaceId }),
    });
    expect(response.status).toBe(403);
  });

  it("allows switching to a workspace in the active organization", async () => {
    const response = await fetch(`${API}/auth/switch-workspace`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionA.session.token}`,
        "X-Organization-Id": registrationA.organization.organizationId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ workspaceId: registrationA.organization.workspaceId }),
    });
    expect(response.status).toBe(200);
    expect(await responseJson<{ workspaceId: string }>(response)).toMatchObject({
      workspaceId: registrationA.organization.workspaceId,
    });
  });

  it("enforces CSRF protection for cookie mutations and revokes valid sessions", async () => {
    const logoutSession = await login(emailA);
    const missingTokenResponse = await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { Cookie: logoutSession.cookie },
    });
    expect(missingTokenResponse.status).toBe(403);

    const csrfResponse = await fetch(`${API}/auth/csrf`);
    const { token } = await responseJson<{ token: string }>(csrfResponse);
    const cookie = `${logoutSession.cookie}; nexus_csrf=${encodeURIComponent(token)}`;

    const invalidTokenResponse = await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie, "X-CSRF-Token": "invalid" },
    });
    expect(invalidTokenResponse.status).toBe(403);

    const crossSiteResponse = await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        "X-CSRF-Token": token,
        Origin: "https://attacker.example",
      },
    });
    expect(crossSiteResponse.status).toBe(403);

    const logoutResponse = await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        "X-CSRF-Token": token,
        Origin: "http://localhost:3000",
      },
    });
    expect(logoutResponse.status).toBe(200);

    const meResponse = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${logoutSession.session.token}` },
    });
    expect((await responseJson<MeResponse>(meResponse)).user).toBeNull();

    const bearerSession = await login(emailA);
    const bearerLogout = await fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearerSession.session.token}` },
    });
    expect(bearerLogout.status).toBe(200);
  });

  it("keeps tenant B's session independent", async () => {
    const response = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${sessionB.session.token}` },
    });
    const me = await responseJson<MeResponse>(response);
    expect(me.user?.email).toBe(emailB);
    expect(me.organizationId).toBe(registrationB.organization.organizationId);
  });
});
