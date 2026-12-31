import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";
import { dashboards } from "@db/schema";
import { dashboardLayoutSchema, dataSourceSchema, type DataRow } from "@contracts/bi";
import { getOperationalData } from "../services/operationalData";

const organizationInput = z.object({
  organizationId: z.string().min(1),
  workspaceId: z.string().optional(),
});

export const biRouter = createRouter({
  list: authedQuery.input(organizationInput).query(async ({ input, ctx }) => {
    if (input.workspaceId) {
      await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    } else {
      await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    }
    const conditions = [eq(dashboards.organizationId, input.organizationId)];
    if (input.workspaceId) conditions.push(eq(dashboards.workspaceId, input.workspaceId));
    return getDb().select({
      id: dashboards.id,
      name: dashboards.name,
      description: dashboards.description,
      isPublic: dashboards.isPublic,
      version: dashboards.version,
      updatedAt: dashboards.updatedAt,
    }).from(dashboards).where(and(...conditions)).orderBy(desc(dashboards.updatedAt));
  }),

  get: authedQuery.input(z.object({ id: z.string().min(1) })).query(async ({ input, ctx }) => {
    const [dashboard] = await getDb().select().from(dashboards).where(eq(dashboards.id, input.id)).limit(1);
    if (!dashboard) throw new TRPCError({ code: "NOT_FOUND", message: "Dashboard not found" });
    await assertOrganizationMember(ctx.auth.user!.id, dashboard.organizationId);
    return { ...dashboard, layout: dashboardLayoutSchema.parse(dashboard.layout ?? { widgets: [] }) };
  }),

  create: authedMutation.input(z.object({
    name: z.string().min(1).max(160),
    description: z.string().max(2000).optional(),
    organizationId: z.string().min(1),
    workspaceId: z.string().min(1),
  })).mutation(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const id = createId();
    await getDb().insert(dashboards).values({
      id,
      name: input.name,
      description: input.description,
      organizationId: input.organizationId,
      workspaceId: input.workspaceId,
      createdBy: ctx.auth.user!.id,
      layout: { widgets: [], filters: { search: "" } },
    });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).max(160).optional(),
    description: z.string().max(2000).optional(),
    layout: dashboardLayoutSchema.optional(),
    isPublic: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [dashboard] = await db.select().from(dashboards).where(eq(dashboards.id, input.id)).limit(1);
    if (!dashboard) throw new TRPCError({ code: "NOT_FOUND", message: "Dashboard not found" });
    await assertOrganizationMember(ctx.auth.user!.id, dashboard.organizationId);
    await db.update(dashboards).set({
      name: input.name,
      description: input.description,
      layout: input.layout,
      isPublic: input.isPublic,
      version: sql`${dashboards.version} + 1`,
    }).where(eq(dashboards.id, input.id));
    return { ok: true, version: dashboard.version + 1 };
  }),

  remove: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [dashboard] = await db.select().from(dashboards).where(eq(dashboards.id, input.id)).limit(1);
    if (!dashboard) throw new TRPCError({ code: "NOT_FOUND", message: "Dashboard not found" });
    await assertOrganizationMember(ctx.auth.user!.id, dashboard.organizationId);
    await db.delete(dashboards).where(eq(dashboards.id, input.id));
    return { ok: true };
  }),

  sourceData: authedQuery.input(z.object({
    organizationId: z.string().min(1),
    source: dataSourceSchema,
  })).query(async ({ input, ctx }): Promise<DataRow[]> => {
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    return getOperationalData(input.source, input.organizationId);
  }),
});
