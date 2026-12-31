import { z } from "zod";
import { createRouter, publicQuery, publicMutation, authedMutation } from "../middleware";
import { registerUser, loginUser, logoutUser, createOrganization, getUserOrganizations, getOrganizationWorkspaces, getActiveOrganizationContext, AuthServiceError, sendInitialEmailVerification } from "../services/auth";
import { TRPCError } from "@trpc/server";
import { getDb } from "../queries/connection";
import { memberships } from "@db/schema";
import { eq, and } from "drizzle-orm";

export const authRouter = createRouter({
  me: publicQuery.query(async ({ ctx }) => {
    if (!ctx.auth.isAuthenticated || !ctx.auth.user) {
      return null;
    }
    const context = await getActiveOrganizationContext(
      ctx.auth.user.id,
      ctx.auth.organizationId,
      ctx.auth.workspaceId,
    );
    return {
      user: ctx.auth.user,
      organizationId: context.organizationId,
      workspaceId: context.workspaceId,
      organizations: context.organizations.map(o => ({
        id: o.organization.id,
        name: o.organization.name,
        slug: o.organization.slug,
        role: o.role.slug,
        logoUrl: o.organization.logoUrl,
      })),
      workspaces: context.workspaces.map(w => ({ id: w.id, name: w.name, slug: w.slug })),
      isSuperAdmin: ctx.auth.isSuperAdmin,
    };
  }),

  register: publicMutation.input(z.object({
    email: z.string().email(),
    password: z.string().min(8),
    name: z.string().min(1),
    organizationName: z.string().min(1).optional(),
  })).mutation(async ({ input }) => {
    let user: Awaited<ReturnType<typeof registerUser>>;
    try {
      user = await registerUser(input.email, input.password, input.name);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        throw new TRPCError({ code: error.code, message: error.message });
      }
      throw error;
    }
    let orgData = null;
    if (input.organizationName) {
      orgData = await createOrganization(input.organizationName, input.organizationName.toLowerCase().replace(/\s+/g, "-"), user.id);
    }
    const verification = await sendInitialEmailVerification(user.id, process.env.APP_BASE_URL || "http://localhost:3000");
    return { user, organization: orgData, verificationDelivery: verification.deliveryStatus };
  }),

  login: publicMutation.input(z.object({
    email: z.string().email(),
    password: z.string().min(1),
  })).mutation(async ({ input }) => {
    const deviceInfo = "trpc-client";
    let result: Awaited<ReturnType<typeof loginUser>>;
    try {
      result = await loginUser(input.email, input.password, deviceInfo);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        throw new TRPCError({ code: error.code, message: error.message });
      }
      throw error;
    }
    if ("mfaRequired" in result) {
      return { mfaRequired: true as const, challengeToken: result.challengeToken };
    }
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
