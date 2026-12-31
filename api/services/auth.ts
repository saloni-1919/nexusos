import { getDb } from "../queries/connection";
import { users, sessions, loginHistory, organizations, memberships, roles, workspaces, emailVerifications, passwordResets, mfaChallenges, mfaRecoveryCodes, emailDeliveries } from "@db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { generateSecret, generateURI, verify } from "otplib";
import { toDataURL } from "qrcode";
import { decryptSecret, encryptSecret, hashToken, randomToken } from "./crypto";
import { recoveryEmail, sendEmail, verificationEmail } from "./email";

type Account = typeof users.$inferSelect;

export class AuthServiceError extends Error {
  public readonly code: "CONFLICT" | "UNAUTHORIZED" | "FORBIDDEN" | "BAD_REQUEST";

  constructor(message: string, code: "CONFLICT" | "UNAUTHORIZED" | "FORBIDDEN" | "BAD_REQUEST") {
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
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
  if (existing.length > 0) throw new AuthServiceError("Email already registered", "CONFLICT");

  const userId = createId();
  const passwordHash = await hashPassword(password);

  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    passwordHash,
    name: name.trim(),
    status: "active",
  });

  return { id: userId, email: normalizedEmail, name: name.trim() };
}

export async function createSessionForUser(user: Account, deviceInfo?: string, ipAddress?: string) {
  const db = getDb();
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

export async function loginUser(email: string, password: string, deviceInfo?: string, ipAddress?: string) {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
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
  if (process.env.REQUIRE_VERIFIED_EMAIL === "true" && !user.emailVerified) {
    throw new AuthServiceError("Verify your email address before signing in", "FORBIDDEN");
  }
  if (user.mfaEnabled) {
    if (!user.mfaSecret) throw new AuthServiceError("Multi-factor authentication is not configured correctly", "FORBIDDEN");
    const challengeToken = randomToken();
    await db.insert(mfaChallenges).values({
      id: createId(),
      userId: user.id,
      tokenHash: hashToken(challengeToken),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      deviceInfo,
      ipAddress,
    });
    return { mfaRequired: true as const, challengeToken };
  }
  return createSessionForUser(user, deviceInfo, ipAddress);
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

async function getAccount(userId: string) {
  const [user] = await getDb().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AuthServiceError("Account not found", "UNAUTHORIZED");
  return user;
}

async function queueAuthEmail(user: Account, category: "verification" | "recovery", content: ReturnType<typeof verificationEmail>) {
  const deliveryId = createId();
  await getDb().insert(emailDeliveries).values({
    id: deliveryId,
    organizationId: "system",
    recipient: user.email,
    subject: content.subject,
    category,
    createdBy: user.id,
  });
  return sendEmail(deliveryId, user.email, content);
}

async function issueVerification(user: Account, origin: string) {
  const db = getDb();
  const token = randomToken();
  await db.update(emailVerifications).set({ usedAt: new Date() }).where(and(
    eq(emailVerifications.userId, user.id),
    isNull(emailVerifications.usedAt),
  ));
  await db.insert(emailVerifications).values({
    id: createId(),
    userId: user.id,
    token: hashToken(token),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  const verifyUrl = `${origin}/#/verify-email?token=${encodeURIComponent(token)}`;
  return queueAuthEmail(user, "verification", verificationEmail({ name: user.name || user.email, verifyUrl }));
}

export async function requestEmailVerification(email: string, origin: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (!user || user.emailVerified || user.status === "deleted") return { accepted: true as const };
  const delivery = await issueVerification(user, origin);
  return { accepted: true as const, deliveryStatus: delivery.status };
}

export async function sendInitialEmailVerification(userId: string, origin: string) {
  const user = await getAccount(userId);
  const delivery = await issueVerification(user, origin);
  return { deliveryStatus: delivery.status };
}

export async function verifyEmailAddress(token: string) {
  const db = getDb();
  const [verification] = await db.select().from(emailVerifications)
    .where(eq(emailVerifications.token, hashToken(token))).limit(1);
  if (!verification || verification.usedAt || verification.expiresAt <= new Date()) {
    throw new AuthServiceError("Verification link is invalid, expired, or already used", "BAD_REQUEST");
  }
  await db.transaction(async (tx) => {
    await tx.update(emailVerifications).set({ usedAt: new Date() }).where(eq(emailVerifications.id, verification.id));
    await tx.update(users).set({ emailVerified: true }).where(eq(users.id, verification.userId));
  });
  return { verified: true as const };
}

export async function requestPasswordRecovery(email: string, origin: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (!user || user.status === "deleted") return { accepted: true as const };
  const token = randomToken();
  await db.update(passwordResets).set({ usedAt: new Date() }).where(and(
    eq(passwordResets.userId, user.id),
    isNull(passwordResets.usedAt),
  ));
  await db.insert(passwordResets).values({
    id: createId(),
    userId: user.id,
    token: hashToken(token),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });
  const resetUrl = `${origin}/#/reset-password?token=${encodeURIComponent(token)}`;
  const delivery = await queueAuthEmail(user, "recovery", recoveryEmail({ name: user.name || user.email, resetUrl }));
  return { accepted: true as const, deliveryStatus: delivery.status };
}

export async function resetPasswordWithToken(token: string, password: string) {
  const db = getDb();
  const [reset] = await db.select().from(passwordResets)
    .where(eq(passwordResets.token, hashToken(token))).limit(1);
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
    throw new AuthServiceError("Reset link is invalid, expired, or already used", "BAD_REQUEST");
  }
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, reset.id));
    await tx.update(users).set({ passwordHash }).where(eq(users.id, reset.userId));
    await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.userId, reset.userId));
    await tx.update(mfaChallenges).set({ usedAt: new Date() }).where(and(
      eq(mfaChallenges.userId, reset.userId),
      isNull(mfaChallenges.usedAt),
    ));
  });
  return { reset: true as const };
}

export async function getMfaStatus(userId: string) {
  const user = await getAccount(userId);
  const codes = await getDb().select({ id: mfaRecoveryCodes.id }).from(mfaRecoveryCodes)
    .where(and(eq(mfaRecoveryCodes.userId, userId), isNull(mfaRecoveryCodes.usedAt)));
  return {
    enabled: user.mfaEnabled,
    emailVerified: user.emailVerified,
    recoveryCodesRemaining: codes.length,
  };
}

export async function setupMfa(userId: string) {
  const user = await getAccount(userId);
  if (user.mfaEnabled) throw new AuthServiceError("Multi-factor authentication is already enabled", "CONFLICT");
  const secret = generateSecret();
  await getDb().update(users).set({ mfaSecret: encryptSecret(secret) }).where(eq(users.id, userId));
  const keyUri = generateURI({ issuer: "NexusOS", label: user.email, secret });
  return {
    secret,
    keyUri,
    qrCode: await toDataURL(keyUri, { errorCorrectionLevel: "M", margin: 2, width: 240 }),
  };
}

function recoveryCode() {
  const value = randomToken(8).replace(/[-_]/g, "A").slice(0, 10).toUpperCase();
  return `${value.slice(0, 5)}-${value.slice(5)}`;
}

async function validateMfaCode(user: Account, code: string, allowRecovery: boolean) {
  const trimmed = code.trim();
  if (/^\d{6}$/.test(trimmed)) {
    if (!user.mfaSecret) return false;
    try {
      const result = await verify({ secret: decryptSecret(user.mfaSecret), token: trimmed });
      return result.valid;
    } catch {
      return false;
    }
  }
  if (!allowRecovery) return false;
  const normalized = trimmed.toUpperCase().replace(/\s+/g, "");
  const db = getDb();
  const [recovery] = await db.select().from(mfaRecoveryCodes)
    .where(and(eq(mfaRecoveryCodes.userId, user.id), eq(mfaRecoveryCodes.codeHash, hashToken(normalized)))).limit(1);
  if (!recovery || recovery.usedAt) return false;
  await db.update(mfaRecoveryCodes).set({ usedAt: new Date() }).where(and(
    eq(mfaRecoveryCodes.id, recovery.id),
    isNull(mfaRecoveryCodes.usedAt),
  ));
  return true;
}

export async function enableMfa(userId: string, code: string) {
  const user = await getAccount(userId);
  if (user.mfaEnabled) throw new AuthServiceError("Multi-factor authentication is already enabled", "CONFLICT");
  if (!user.mfaSecret || !(await validateMfaCode(user, code, false))) {
    throw new AuthServiceError("Invalid authenticator code", "UNAUTHORIZED");
  }
  const codes = Array.from({ length: 10 }, recoveryCode);
  await getDb().transaction(async (tx) => {
    await tx.update(users).set({ mfaEnabled: true }).where(eq(users.id, userId));
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
    await tx.insert(mfaRecoveryCodes).values(codes.map((code) => ({
      id: createId(),
      userId,
      codeHash: hashToken(code),
    })));
  });
  return { enabled: true as const, recoveryCodes: codes };
}

export async function completeMfaLogin(challengeToken: string, code: string) {
  const db = getDb();
  const [challenge] = await db.select().from(mfaChallenges)
    .where(eq(mfaChallenges.tokenHash, hashToken(challengeToken))).limit(1);
  if (!challenge || challenge.usedAt || challenge.expiresAt <= new Date() || challenge.attempts >= 5) {
    throw new AuthServiceError("MFA challenge is invalid or expired", "UNAUTHORIZED");
  }
  const user = await getAccount(challenge.userId);
  if (user.status !== "active") throw new AuthServiceError("Account suspended", "FORBIDDEN");
  const valid = await validateMfaCode(user, code, true);
  if (!valid) {
    await db.update(mfaChallenges).set({ attempts: challenge.attempts + 1 }).where(eq(mfaChallenges.id, challenge.id));
    throw new AuthServiceError("Invalid authentication or recovery code", "UNAUTHORIZED");
  }
  await db.update(mfaChallenges).set({ usedAt: new Date() }).where(eq(mfaChallenges.id, challenge.id));
  return createSessionForUser(user, challenge.deviceInfo || undefined, challenge.ipAddress || undefined);
}

export async function disableMfa(userId: string, password: string, code: string) {
  const user = await getAccount(userId);
  if (!user.mfaEnabled) return { enabled: false as const };
  if (!(await verifyPassword(password, user.passwordHash || "")) || !(await validateMfaCode(user, code, true))) {
    throw new AuthServiceError("Password or authentication code is invalid", "UNAUTHORIZED");
  }
  await getDb().transaction(async (tx) => {
    await tx.update(users).set({ mfaEnabled: false, mfaSecret: null }).where(eq(users.id, userId));
    await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
  });
  return { enabled: false as const };
}

export { hashPassword, verifyPassword, generateToken };
