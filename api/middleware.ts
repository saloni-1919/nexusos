import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { log } from "./lib/logger";
import { assertOrganizationMember } from "./services/tenant";

async function assertOrganizationInput(userId: string, input: unknown) {
  if (typeof input !== "object" || input === null || !("organizationId" in input)) return;
  const organizationId = (input as { organizationId?: unknown }).organizationId;
  if (typeof organizationId === "string" && organizationId) {
    await assertOrganizationMember(userId, organizationId);
  }
}

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    if (error.code === "INTERNAL_SERVER_ERROR") {
      log.error("trpc procedure failed", {
        path: shape.data?.path,
        code: error.code,
        error: error.message,
      });
    }
    return shape;
  },
});

export const createRouter = t.router;
export const publicQuery = t.procedure;
export const publicMutation = t.procedure;

// Auth-protected procedures
export const authedQuery = t.procedure.use(async ({ ctx, next, getRawInput }) => {
  if (!ctx.auth.isAuthenticated || !ctx.auth.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Authentication required" });
  }
  await assertOrganizationInput(ctx.auth.user.id, await getRawInput());
  return next({ ctx: { ...ctx, auth: ctx.auth } });
});

export const authedMutation = t.procedure.use(async ({ ctx, next, getRawInput }) => {
  if (!ctx.auth.isAuthenticated || !ctx.auth.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Authentication required" });
  }
  await assertOrganizationInput(ctx.auth.user.id, await getRawInput());
  return next({ ctx: { ...ctx, auth: ctx.auth } });
});

// Super admin procedures
export const adminQuery = t.procedure.use(({ ctx, next }) => {
  if (!ctx.auth.isAuthenticated || !ctx.auth.isSuperAdmin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Super admin access required" });
  }
  return next({ ctx: { ...ctx, auth: ctx.auth } });
});

export const adminMutation = t.procedure.use(({ ctx, next }) => {
  if (!ctx.auth.isAuthenticated || !ctx.auth.isSuperAdmin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Super admin access required" });
  }
  return next({ ctx: { ...ctx, auth: ctx.auth } });
});
