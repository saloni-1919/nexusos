import { getDb } from "../queries/connection";
import { users, sessions, loginHistory, organizations, memberships, roles, workspaces } from "@db/schema";
import { and, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export class AuthServiceError extends Error {
  public readonly code: "CONFLICT" | "UNAUTHORIZED" | "FORBIDDEN";

  constructor(message: string, code: "CONFLICT" | "UNAUTHORIZED" | "FORBIDDEN") {
    super(message);
    this.name = "AuthServiceError";
    this.code = code;
  }
}

// PBKDF2 password hashing using Web Crypto API
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const key = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    256
  );
  const saltB64 = btoa(String.fromCharCode(...salt));
  const keyB64 = btoa(String.fromCharCode(...new Uint8Array(key)));
  return `${saltB64}.${keyB64}`;
}

async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [saltB64, keyB64] = hash.split(".");
  if (!saltB64 || !keyB64) return false;
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const key = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    256
  );
  const computedB64 = btoa(String.fromCharCode(...new Uint8Array(key)));
  return computedB64 === keyB64;
}

function generateToken(): string {
  const arr = new Uint8Array(48);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr)).replace(/[+/=]/g, "").slice(0, 64);
}

const DEFAULT_ROLES = [
  { id: "role-super-admin", name: "Super Administrator", slug: "super-admin", isSystem: true },
  { id: "role-owner", name: "Organization Owner", slug: "owner", isSystem: true },
  { id: "role-admin", name: "Organization Administrator", slug: "admin", isSystem: true },
  { id: "role-finance", name: "Finance Manager", slug: "finance-manager", isSystem: true },
  { id: "role-ops", name: "Operations Manager", slug: "operations-manager", isSystem: true },
  { id: "role-procurement", name: "Procurement Manager", slug: "procurement-manager", isSystem: true },
  { id: "role-sales", name: "Sales Manager", slug: "sales-manager", isSystem: true },
  { id: "role-analyst", name: "Data Analyst", slug: "data-analyst", isSystem: true },
  { id: "role-engineer", name: "Data Engineer", slug: "data-engineer", isSystem: true },
  { id: "role-employee", name: "Employee", slug: "employee", isSystem: true },
  { id: "role-viewer", name: "Viewer", slug: "viewer", isSystem: true },
  { id: "role-auditor", name: "Auditor", slug: "auditor", isSystem: true },
];

export async function seedRoles() {
  const db = getDb();
  for (const role of DEFAULT_ROLES) {
    await db.insert(roles).values(role).onDuplicateKeyUpdate({ set: { name: role.name } });
  }
}

export async function registerUser(email: string, password: string, name: string) {
  const db = getDb();
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) throw new AuthServiceError("Email already registered", "CONFLICT");

  const userId = createId();
  const passwordHash = await hashPassword(password);

  await db.insert(users).values({
    id: userId,
    email,
    passwordHash,
    name,
    status: "active",
  });

  return { id: userId, email, name };
}

export async function loginUser(email: string, password: string, deviceInfo?: string, ipAddress?: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) throw new AuthServiceError("Invalid credentials", "UNAUTHORIZED");
  if (user.status !== "active") throw new AuthServiceError("Account suspended", "FORBIDDEN");

  const valid = await verifyPassword(password, user.passwordHash || "");
  if (!valid) {
    await db.insert(loginHistory).values({
      id: createId(),
      userId: user.id,
      ipAddress,
      deviceInfo,
      success: false,
      failureReason: "Invalid password",
    });
    throw new AuthServiceError("Invalid credentials", "UNAUTHORIZED");
  }

  const sessionId = createId();
  const token = generateToken();
  const refreshToken = generateToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    await tx.insert(sessions).values({
      id: sessionId,
      userId: user.id,
      token,
      refreshToken,
      deviceInfo,
      ipAddress,
      expiresAt,
    });
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await tx.insert(loginHistory).values({
      id: createId(),
      userId: user.id,
      ipAddress,
      deviceInfo,
      success: true,
    });
  });

  return {
    user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl },
    session: { id: sessionId, token, refreshToken, expiresAt },
  };
}

export async function validateSession(token: string) {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.token, token)).limit(1);
  if (!session) return null;
  if (session.revokedAt) return null;
  if (new Date() > session.expiresAt) return null;

  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user || user.status !== "active") return null;

  return { user, session };
}

export async function logoutUser(token: string) {
  const db = getDb();
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.token, token));
}

export async function logoutAllSessions(userId: string) {
  const db = getDb();
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.userId, userId));
}

export async function createOrganization(name: string, slug: string, ownerId: string) {
  const db = getDb();
  const orgId = createId();
  const wsId = createId();

  await db.transaction(async (tx) => {
    await tx.insert(organizations).values({
      id: orgId,
      name,
      slug,
      ownerId,
      status: "active",
    });
    await tx.insert(memberships).values({
      id: createId(),
      userId: ownerId,
      organizationId: orgId,
      roleId: "role-owner",
      acceptedAt: new Date(),
    });
    await tx.insert(workspaces).values({
      id: wsId,
      name: "Default Workspace",
      slug: "default",
      organizationId: orgId,
      createdBy: ownerId,
    });
  });

  return { organizationId: orgId, workspaceId: wsId };
}

export async function getUserOrganizations(userId: string) {
  const db = getDb();
  return db.select({
    membership: memberships,
    organization: organizations,
    role: roles,
  }).from(memberships)
    .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .innerJoin(roles, eq(memberships.roleId, roles.id))
    .where(eq(memberships.userId, userId));
}

export async function getOrganizationWorkspaces(organizationId: string) {
  const db = getDb();
  return db.select().from(workspaces).where(eq(workspaces.organizationId, organizationId));
}

export async function getAccessibleOrganizationId(userId: string, organizationId?: string | null) {
  if (!organizationId) return null;
  const [membership] = await getDb().select({ id: memberships.id }).from(memberships).where(
    and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)),
  ).limit(1);
  return membership ? organizationId : null;
}

export async function getActiveOrganizationContext(
  userId: string,
  requestedOrganizationId?: string | null,
  requestedWorkspaceId?: string | null,
) {
  const userOrganizations = await getUserOrganizations(userId);
  const activeOrganization = (requestedOrganizationId
    ? userOrganizations.find((entry) => entry.organization.id === requestedOrganizationId)
    : userOrganizations[0]) ?? userOrganizations[0];

  if (!activeOrganization) {
    return {
      organizationId: null,
      workspaceId: null,
      organizations: userOrganizations,
      workspaces: [],
    };
  }

  const organizationWorkspaces = await getOrganizationWorkspaces(activeOrganization.organization.id);
  const workspaceId = requestedWorkspaceId && organizationWorkspaces.some((workspace) => workspace.id === requestedWorkspaceId)
    ? requestedWorkspaceId
    : organizationWorkspaces[0]?.id ?? null;

  return {
    organizationId: activeOrganization.organization.id,
    workspaceId,
    organizations: userOrganizations,
    workspaces: organizationWorkspaces,
  };
}

export { hashPassword, verifyPassword, generateToken };
