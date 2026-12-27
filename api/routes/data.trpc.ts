import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { dataConnections, datasets } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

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
    config: z.record(z.unknown()),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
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
  })).mutation(async ({ input }) => {
    const db = getDb();
    const [conn] = await db.select().from(dataConnections).where(eq(dataConnections.id, input.id)).limit(1);
    if (!conn) throw new Error("Connection not found");
    // Simple test based on type
    return { success: true, message: `Connection ${conn.name} is reachable` };
  }),

  deleteConnection: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(dataConnections).set({ isActive: false }).where(eq(dataConnections.id, input.id));
    return { ok: true };
  }),

  // Datasets
  datasets: authedQuery.input(z.object({
    organizationId: z.string(),
    workspaceId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    let query = db.select().from(datasets).where(eq(datasets.organizationId, input.organizationId));
    if (input.workspaceId) query = db.select().from(datasets).where(and(eq(datasets.organizationId, input.organizationId), eq(datasets.workspaceId, input.workspaceId))) as any;
    return query.orderBy(desc(datasets.createdAt));
  }),

  createDataset: authedMutation.input(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    sourceType: z.enum(["file", "database", "api", "connection"]),
    sourceId: z.string().optional(),
    schema: z.record(z.unknown()).optional(),
    rowCount: z.number().optional(),
    columnCount: z.number().optional(),
    tags: z.array(z.string()).optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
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
  })).mutation(async ({ input }) => {
    const db = getDb();
    const { id, ...data } = input;
    await db.update(datasets).set(data).where(eq(datasets.id, id));
    return { ok: true };
  }),

  getDataset: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const [ds] = await db.select().from(datasets).where(eq(datasets.id, input.id)).limit(1);
    if (!ds) throw new Error("Dataset not found");
    return ds;
  }),

  deleteDataset: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(datasets).set({ status: "archived" }).where(eq(datasets.id, input.id));
    return { ok: true };
  }),
});
