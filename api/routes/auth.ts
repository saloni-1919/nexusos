import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  registerUser,
  loginUser,
  logoutUser,
  createOrganization,
  getUserOrganizations,
  getOrganizationWorkspaces,
  getActiveOrganizationContext,
  seedRoles,
  AuthServiceError,
  sendInitialEmailVerification,
  requestEmailVerification,
  verifyEmailAddress,
  requestPasswordRecovery,
  resetPasswordWithToken,
  getMfaStatus,
  setupMfa,
  enableMfa,
  completeMfaLogin,
  disableMfa,
} from "../services/auth";
import {
  authMiddleware,
  requireAuth,
  setSessionCookie,
  clearSessionCookie,
  type AuthContext,
} from "../middleware/auth";
import { getDb } from "../queries/connection";
import { memberships, auditLogs } from "@db/schema";
import { and, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { issueCsrfToken, setCsrfCookie } from "../middleware/csrf";

const auth = new Hono<{ Variables: { auth: AuthContext } }>();

auth.get("/csrf", (c) => {
  const token = issueCsrfToken();
  setCsrfCookie(c, token);
  return c.json({ token });
});

function applicationOrigin(url: string) {
  const configured = process.env.APP_BASE_URL?.trim();
  return configured ? new URL(configured).origin : new URL(url).origin;
}

function authErrorStatus(code: AuthServiceError["code"]) {
  if (code === "CONFLICT") return 409 as const;
  if (code === "FORBIDDEN") return 403 as const;
  if (code === "BAD_REQUEST") return 400 as const;
  return 401 as const;
}

// Seed roles on first use
let rolesSeeded = false;
async function ensureRoles() {
  if (!rolesSeeded) {
    await seedRoles();
    rolesSeeded = true;
  }
}

auth.post(
  "/register",
  zValidator(
    "json",
    z.object({
      email: z.string().email(),
      password: z.string().min(8),
      name: z.string().min(1),
      organizationName: z.string().min(1).optional(),
    }),
  ),
  async (c) => {
    await ensureRoles();
    const { email, password, name, organizationName } = c.req.valid("json");
    let user: Awaited<ReturnType<typeof registerUser>>;
    try {
      user = await registerUser(email, password, name);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        const status = authErrorStatus(error.code);
        return c.json({ error: { code: error.code, message: error.message } }, status);
      }
      throw error;
    }

    let orgData = null;
    if (organizationName) {
      orgData = await createOrganization(
        organizationName,
        organizationName.toLowerCase().replace(/\s+/g, "-"),
        user.id,
      );
    }

    // Audit log
    const db = getDb();
    await db.insert(auditLogs).values({
      id: createId(),
      actorId: user.id,
      actorType: "user",
      organizationId: orgData?.organizationId || "system",
      action: "user.register",
      resourceType: "user",
      resourceId: user.id,
      outcome: "success",
      ipAddress: c.req.header("x-forwarded-for") || c.req.header("x-real-ip"),
      userAgent: c.req.header("user-agent"),
    });

    const verification = await sendInitialEmailVerification(user.id, applicationOrigin(c.req.url));
    return c.json({ user, organization: orgData, verificationDelivery: verification.deliveryStatus }, 201);
  },
);

auth.post(
  "/login",
  zValidator(
    "json",
    z.object({
      email: z.string().email(),
      password: z.string().min(1),
    }),
  ),
  async (c) => {
    await ensureRoles();
    const { email, password } = c.req.valid("json");
    const deviceInfo = c.req.header("user-agent");
    const ipAddress =
      c.req.header("x-forwarded-for") || c.req.header("x-real-ip");

    let result: Awaited<ReturnType<typeof loginUser>>;
    try {
      result = await loginUser(email, password, deviceInfo, ipAddress);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        const status = authErrorStatus(error.code);
        return c.json({ error: { code: error.code, message: error.message } }, status);
      }
      throw error;
    }
    if ("mfaRequired" in result) {
      return c.json({ mfaRequired: true, challengeToken: result.challengeToken }, 202);
    }
    setSessionCookie(c, result.session.token);

    // Get user's organizations
    const orgs = await getUserOrganizations(result.user.id);

    return c.json({
      user: result.user,
      session: result.session,
      organizations: orgs.map((o) => ({
        id: o.organization.id,
        name: o.organization.name,
        slug: o.organization.slug,
        role: o.role.slug,
        logoUrl: o.organization.logoUrl,
      })),
    });
  },
);

auth.post("/verify-email", zValidator("json", z.object({ token: z.string().min(20).max(255) })), async (c) => {
  try {
    return c.json(await verifyEmailAddress(c.req.valid("json").token));
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.post("/resend-verification", zValidator("json", z.object({ email: z.string().email() })), async (c) => {
  const result = await requestEmailVerification(c.req.valid("json").email, applicationOrigin(c.req.url));
  return c.json(result, 202);
});

auth.post("/forgot-password", zValidator("json", z.object({ email: z.string().email() })), async (c) => {
  const result = await requestPasswordRecovery(c.req.valid("json").email, applicationOrigin(c.req.url));
  return c.json(result, 202);
});

auth.post("/reset-password", zValidator("json", z.object({
  token: z.string().min(20).max(255),
  password: z.string().min(12).max(128),
})), async (c) => {
  try {
    const { token, password } = c.req.valid("json");
    return c.json(await resetPasswordWithToken(token, password));
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.post("/mfa/login", zValidator("json", z.object({
  challengeToken: z.string().min(20).max(255),
  code: z.string().min(6).max(32),
})), async (c) => {
  try {
    const { challengeToken, code } = c.req.valid("json");
    const result = await completeMfaLogin(challengeToken, code);
    setSessionCookie(c, result.session.token);
    const orgs = await getUserOrganizations(result.user.id);
    return c.json({
      user: result.user,
      session: result.session,
      organizations: orgs.map((o) => ({ id: o.organization.id, name: o.organization.name, slug: o.organization.slug, role: o.role.slug, logoUrl: o.organization.logoUrl })),
    });
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.get("/mfa/status", authMiddleware, requireAuth, async (c) => {
  return c.json(await getMfaStatus(c.get("auth").user!.id));
});

auth.post("/mfa/setup", authMiddleware, requireAuth, async (c) => {
  try {
    return c.json(await setupMfa(c.get("auth").user!.id));
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.post("/mfa/enable", authMiddleware, requireAuth, zValidator("json", z.object({ code: z.string().regex(/^\d{6}$/) })), async (c) => {
  try {
    return c.json(await enableMfa(c.get("auth").user!.id, c.req.valid("json").code));
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.post("/mfa/disable", authMiddleware, requireAuth, zValidator("json", z.object({
  password: z.string().min(1).max(128),
  code: z.string().min(6).max(32),
})), async (c) => {
  try {
    const { password, code } = c.req.valid("json");
    return c.json(await disableMfa(c.get("auth").user!.id, password, code));
  } catch (error) {
    if (error instanceof AuthServiceError) return c.json({ error: { code: error.code, message: error.message } }, authErrorStatus(error.code));
    throw error;
  }
});

auth.post("/logout", authMiddleware, async (c) => {
  const auth = c.get("auth");
  if (auth.session?.token) {
    await logoutUser(auth.session.token);
  }
  clearSessionCookie(c);
  return c.json({ ok: true });
});

auth.get("/me", authMiddleware, async (c) => {
  const auth = c.get("auth");
  if (!auth.isAuthenticated) {
    return c.json({
      user: null,
      organizationId: null,
      workspaceId: null,
      organizations: [],
      workspaces: [],
      isSuperAdmin: false,
    });
  }

  const context = await getActiveOrganizationContext(
    auth.user!.id,
    auth.organizationId,
    auth.workspaceId,
  );

  return c.json({
    user: auth.user,
    organizationId: context.organizationId,
    workspaceId: context.workspaceId,
    organizations: context.organizations.map((o) => ({
      id: o.organization.id,
      name: o.organization.name,
      slug: o.organization.slug,
      role: o.role.slug,
      logoUrl: o.organization.logoUrl,
    })),
    workspaces: context.workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
    })),
    isSuperAdmin: auth.isSuperAdmin,
  });
});

auth.post(
  "/switch-org",
  authMiddleware,
  requireAuth,
  zValidator(
    "json",
    z.object({
      organizationId: z.string(),
    }),
  ),
  async (c) => {
    const auth = c.get("auth");
    const { organizationId } = c.req.valid("json");

    const db = getDb();
    const [membership] = await db
      .select()
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, auth.user!.id),
          eq(memberships.organizationId, organizationId),
        ),
      )
      .limit(1);

    if (!membership) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Not a member of this organization",
          },
        },
        403,
      );
    }

    const workspaces = await getOrganizationWorkspaces(organizationId);
    const defaultWorkspace = workspaces[0];

    return c.json({
      organizationId,
      workspaceId: defaultWorkspace?.id || null,
      workspaces: workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        slug: w.slug,
      })),
    });
  },
);

auth.post(
  "/switch-workspace",
  authMiddleware,
  requireAuth,
  zValidator(
    "json",
    z.object({
      workspaceId: z.string().min(1),
    }),
  ),
  async (c) => {
    const auth = c.get("auth");
    const { workspaceId } = c.req.valid("json");
    const context = await getActiveOrganizationContext(
      auth.user!.id,
      auth.organizationId,
      workspaceId,
    );
    if (context.workspaceId !== workspaceId) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Not a member of this workspace",
          },
        },
        403,
      );
    }
    return c.json({ organizationId: context.organizationId, workspaceId });
  },
);

export default auth;
