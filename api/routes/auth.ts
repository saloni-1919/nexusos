import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { registerUser, loginUser, logoutUser, createOrganization, getUserOrganizations, getOrganizationWorkspaces, seedRoles } from "../services/auth";
import { authMiddleware, requireAuth, setSessionCookie, clearSessionCookie } from "../middleware/auth";
import { getDb } from "../queries/connection";
import { users, sessions, organizations, memberships, auditLogs } from "@db/schema";
import { eq, desc, count } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

const auth = new Hono();

// Seed roles on first use
let rolesSeeded = false;
async function ensureRoles() {
  if (!rolesSeeded) {
    await seedRoles();
    rolesSeeded = true;
  }
}

auth.post("/register", zValidator("json", z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  organizationName: z.string().min(1).optional(),
})), async (c) => {
  await ensureRoles();
  const { email, password, name, organizationName } = c.req.valid("json");
  const user = await registerUser(email, password, name);

  let orgData = null;
  if (organizationName) {
    orgData = await createOrganization(organizationName, organizationName.toLowerCase().replace(/\s+/g, "-"), user.id);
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

  return c.json({ user, organization: orgData }, 201);
});

auth.post("/login", zValidator("json", z.object({
  email: z.string().email(),
  password: z.string().min(1),
})), async (c) => {
  await ensureRoles();
  const { email, password } = c.req.valid("json");
  const deviceInfo = c.req.header("user-agent");
  const ipAddress = c.req.header("x-forwarded-for") || c.req.header("x-real-ip");

  const result = await loginUser(email, password, deviceInfo, ipAddress);
  setSessionCookie(c, result.session.token);

  // Get user's organizations
  const orgs = await getUserOrganizations(result.user.id);

  return c.json({
    user: result.user,
    session: result.session,
    organizations: orgs.map(o => ({
      id: o.organization.id,
      name: o.organization.name,
      slug: o.organization.slug,
      role: o.role.slug,
      logoUrl: o.organization.logoUrl,
    })),
  });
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
    return c.json({ error: { code: "UNAUTHORIZED", message: "Not authenticated" } }, 401);
  }

  const orgs = await getUserOrganizations(auth.user!.id);
  let workspaces: any[] = [];
  if (auth.organizationId) {
    workspaces = await getOrganizationWorkspaces(auth.organizationId);
  } else if (orgs.length > 0) {
    workspaces = await getOrganizationWorkspaces(orgs[0].organization.id);
  }

  return c.json({
    user: auth.user,
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    organizations: orgs.map(o => ({
      id: o.organization.id,
      name: o.organization.name,
      slug: o.organization.slug,
      role: o.role.slug,
      logoUrl: o.organization.logoUrl,
    })),
    workspaces: workspaces.map(w => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
    })),
    isSuperAdmin: auth.isSuperAdmin,
  });
});

auth.post("/switch-org", authMiddleware, requireAuth, zValidator("json", z.object({
  organizationId: z.string(),
})), async (c) => {
  const auth = c.get("auth");
  const { organizationId } = c.req.valid("json");

  const db = getDb();
  const [membership] = await db.select().from(memberships)
    .where(and(eq(memberships.userId, auth.user!.id), eq(memberships.organizationId, organizationId)))
    .limit(1);

  if (!membership) {
    return c.json({ error: { code: "FORBIDDEN", message: "Not a member of this organization" } }, 403);
  }

  const workspaces = await getOrganizationWorkspaces(organizationId);
  const defaultWorkspace = workspaces[0];

  return c.json({
    organizationId,
    workspaceId: defaultWorkspace?.id || null,
    workspaces: workspaces.map(w => ({ id: w.id, name: w.name, slug: w.slug })),
  });
});

auth.post("/switch-workspace", authMiddleware, requireAuth, zValidator("json", z.object({
  workspaceId: z.string(),
})), async (c) => {
  const { workspaceId } = c.req.valid("json");
  return c.json({ workspaceId });
});

export default auth;
