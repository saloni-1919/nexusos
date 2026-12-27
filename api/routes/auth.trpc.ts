import { z } from "zod";
import { createRouter, publicQuery, publicMutation, authedQuery, authedMutation } from "../middleware";
import { registerUser, loginUser, logoutUser, createOrganization, getUserOrganizations, getOrganizationWorkspaces, validateSession } from "../services/auth";
import { getDb } from "../queries/connection";
import { users, sessions, organizations, memberships, roles, auditLogs } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const authRouter = createRouter({
  me: publicQuery.query(async ({ ctx }) => {
    if (!ctx.auth.isAuthenticated || !ctx.auth.user) {
      return null;
    }
    const orgs = await getUserOrganizations(ctx.auth.user.id);
    let workspaces: any[] = [];
    const activeOrgId = ctx.auth.organizationId || orgs[0]?.organization.id;
    if (activeOrgId) {
      workspaces = await getOrganizationWorkspaces(activeOrgId);
    }
    return {
      user: ctx.auth.user,
      organizationId: activeOrgId,
      workspaceId: ctx.auth.workspaceId,
      organizations: orgs.map(o => ({
        id: o.organization.id,
        name: o.organization.name,
        slug: o.organization.slug,
        role: o.role.slug,
        logoUrl: o.organization.logoUrl,
      })),
      workspaces: workspaces.map(w => ({ id: w.id, name: w.name, slug: w.slug })),
      isSuperAdmin: ctx.auth.isSuperAdmin,
    };
  }),

  register: publicMutation.input(z.object({
    email: z.string().email(),
    password: z.string().min(8),
    name: z.string().min(1),
    organizationName: z.string().min(1).optional(),
  })).mutation(async ({ input }) => {
    const user = await registerUser(input.email, input.password, input.name);
    let orgData = null;
    if (input.organizationName) {
      orgData = await createOrganization(input.organizationName, input.organizationName.toLowerCase().replace(/\s+/g, "-"), user.id);
    }
    return { user, organization: orgData };
  }),

  login: publicMutation.input(z.object({
    email: z.string().email(),
    password: z.string().min(1),
  })).mutation(async ({ input, ctx }) => {
    const deviceInfo = "trpc-client";
    const result = await loginUser(input.email, input.password, deviceInfo);
    const orgs = await getUserOrganizations(result.user.id);
    return {
      user: result.user,
      session: result.session,
      organizations: orgs.map(o => ({
        id: o.organization.id,
        name: o.organization.name,
        slug: o.organization.slug,
        role: o.role.slug,
      })),
    };
  }),

  logout: authedMutation.mutation(async ({ ctx }) => {
    if (ctx.auth.session?.token) {
      await logoutUser(ctx.auth.session.token);
    }
    return { ok: true };
  }),

  switchOrg: authedMutation.input(z.object({
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [membership] = await db.select().from(memberships)
      .where(and(eq(memberships.userId, ctx.auth.user!.id), eq(memberships.organizationId, input.organizationId)))
      .limit(1);
    if (!membership) throw new Error("Not a member of this organization");
    const workspaces = await getOrganizationWorkspaces(input.organizationId);
    return {
      organizationId: input.organizationId,
      workspaceId: workspaces[0]?.id || null,
      workspaces: workspaces.map(w => ({ id: w.id, name: w.name, slug: w.slug })),
    };
  }),
});
