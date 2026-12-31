import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { dataConnections, datasets } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";

async function getConnection(id: string, userId: string) {
  const [connection] = await getDb().select().from(dataConnections).where(eq(dataConnections.id, id)).limit(1);
  if (!connection) throw new TRPCError({ code: "NOT_FOUND", message: "Connection not found" });
  await assertOrganizationMember(userId, connection.organizationId);
  return connection;
}

async function getAuthorizedDataset(id: string, userId: string) {
  const [dataset] = await getDb().select().from(datasets).where(eq(datasets.id, id)).limit(1);
  if (!dataset) throw new TRPCError({ code: "NOT_FOUND", message: "Dataset not found" });
  await assertOrganizationMember(userId, dataset.organizationId);
  return dataset;
}

export const dataRouter = createRouter({
  connections: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(dataConnections).where(eq(dataConnections.organizationId, input.organizationId)).orderBy(desc(dataConnections.createdAt));
  }),

  createConnection: authedMutation.input(z.object({
    name: z.string().min(1),
    type: z.enum(["mysql", "postgres", "sqlite", "csv", "excel", "json", "xml", "parquet", "s3", "rest_api", "google_sheets"]),
    config: z.record(z.string(), z.unknown()),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const id = createId();
    await db.insert(dataConnections).values({
      id, name: input.name, type: input.type, config: input.config,
      organizationId: input.organizationId, workspaceId: input.workspaceId,
      createdBy: ctx.auth.user!.id,
    });
    return { id };
  }),

  testConnection: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const connection = await getConnection(input.id, ctx.auth.user!.id);
    return {
      success: false,
      message: `${connection.name} is accessible, but live connector validation is not implemented for ${connection.type}.`,
    };
  }),

  deleteConnection: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getConnection(input.id, ctx.auth.user!.id);
    await db.update(dataConnections).set({ isActive: false }).where(eq(dataConnections.id, input.id));
    return { ok: true };
  }),

  // Datasets
  datasets: authedQuery.input(z.object({
    organizationId: z.string(),
    workspaceId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const conditions = [eq(datasets.organizationId, input.organizationId)];
    if (input.workspaceId) conditions.push(eq(datasets.workspaceId, input.workspaceId));
    return db.select().from(datasets).where(and(...conditions)).orderBy(desc(datasets.createdAt));
  }),

  createDataset: authedMutation.input(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    sourceType: z.enum(["file", "database", "api", "connection"]),
    sourceId: z.string().optional(),
    schema: z.record(z.string(), z.unknown()).optional(),
    rowCount: z.number().optional(),
    columnCount: z.number().optional(),
    tags: z.array(z.string()).optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    if (input.sourceType === "connection" && input.sourceId) {
      const connection = await getConnection(input.sourceId, ctx.auth.user!.id);
      if (connection.organizationId !== input.organizationId || connection.workspaceId !== input.workspaceId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Connection is not in this workspace" });
      }
    }
    const id = createId();
    await db.insert(datasets).values({
      id, ...input, createdBy: ctx.auth.user!.id,
    });
    return { id };
  }),

  updateDataset: authedMutation.input(z.object({
    id: z.string(),
    name: z.string().optional(),
    description: z.string().optional(),
    tags: z.array(z.string()).optional(),
    isPublic: z.boolean().optional(),
    status: z.enum(["active", "archived", "processing", "error"]).optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getAuthorizedDataset(input.id, ctx.auth.user!.id);
    const { id, ...data } = input;
    await db.update(datasets).set(data).where(eq(datasets.id, id));
    return { ok: true };
  }),

  getDataset: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input, ctx }) => {
    return getAuthorizedDataset(input.id, ctx.auth.user!.id);
  }),

  deleteDataset: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getAuthorizedDataset(input.id, ctx.auth.user!.id);
    await db.update(datasets).set({ status: "archived" }).where(eq(datasets.id, input.id));
    return { ok: true };
  }),
});
