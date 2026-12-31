import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { connectorIngestions, dataConnections, datasetRows, datasets, datasetSnapshots } from "@db/schema";
import { eq, and, desc, asc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";
import {
  ConnectorError,
  encryptConnectorCredentials,
  queueConnectorIngestion,
  testConnectorConnection,
  validateConnectorConfiguration,
} from "../services/connectors";
import { validateCronExpression } from "../services/jobs";

const connectionTypes = z.enum([
  "mysql", "postgres", "sqlite", "mssql", "mongodb", "snowflake", "bigquery", "redshift",
  "s3", "azure_blob", "gcs", "google_sheets", "rest_api", "webhook", "csv", "excel", "json", "xml", "parquet",
]);
const configSchema = z.record(z.string(), z.unknown());
const credentialSchema = z.record(z.string(), z.unknown());

function validateConfiguration(type: string, config: Record<string, unknown>, credentials?: Record<string, unknown>) {
  try {
    validateConnectorConfiguration(type, config, credentials);
  } catch (error) {
    if (error instanceof ConnectorError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
    throw error;
  }
}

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

const connectionColumns = {
  id: dataConnections.id,
  name: dataConnections.name,
  type: dataConnections.type,
  config: dataConnections.config,
  isActive: dataConnections.isActive,
  lastSyncAt: dataConnections.lastSyncAt,
  lastSyncStatus: dataConnections.lastSyncStatus,
  lastSyncError: dataConnections.lastSyncError,
  lastSyncRowCount: dataConnections.lastSyncRowCount,
  lastSyncDurationMs: dataConnections.lastSyncDurationMs,
  lastValidatedAt: dataConnections.lastValidatedAt,
  consecutiveFailures: dataConnections.consecutiveFailures,
  refreshSchedule: dataConnections.refreshSchedule,
  refreshEnabled: dataConnections.refreshEnabled,
  organizationId: dataConnections.organizationId,
  workspaceId: dataConnections.workspaceId,
  createdBy: dataConnections.createdBy,
  createdAt: dataConnections.createdAt,
  updatedAt: dataConnections.updatedAt,
};

export const dataRouter = createRouter({
  connections: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input, ctx }) => {
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    return getDb().select(connectionColumns).from(dataConnections)
      .where(eq(dataConnections.organizationId, input.organizationId)).orderBy(desc(dataConnections.createdAt));
  }),

  createConnection: authedMutation.input(z.object({
    name: z.string().trim().min(1).max(255),
    type: connectionTypes,
    config: configSchema,
    credentials: credentialSchema.optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
    refreshSchedule: z.string().max(100).nullable().optional(),
    refreshEnabled: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    validateConfiguration(input.type, input.config, input.credentials);
    if (input.refreshSchedule && !validateCronExpression(input.refreshSchedule)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid five-field refresh cron expression" });
    }
    const id = createId();
    await db.insert(dataConnections).values({
      id,
      name: input.name,
      type: input.type,
      config: input.config,
      credentials: encryptConnectorCredentials(input.credentials ?? {}),
      organizationId: input.organizationId,
      workspaceId: input.workspaceId,
      createdBy: ctx.auth.user!.id,
      refreshSchedule: input.refreshSchedule,
      refreshEnabled: input.refreshEnabled ?? false,
    });
    return { id };
  }),

  updateConnection: authedMutation.input(z.object({
    id: z.string(),
    name: z.string().trim().min(1).max(255).optional(),
    config: configSchema.optional(),
    credentials: credentialSchema.optional(),
    refreshSchedule: z.string().max(100).nullable().optional(),
    refreshEnabled: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const connection = await getConnection(input.id, ctx.auth.user!.id);
    const config = input.config ?? connection.config;
    validateConfiguration(connection.type, config, input.credentials);
    if (input.refreshSchedule && !validateCronExpression(input.refreshSchedule)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid five-field refresh cron expression" });
    }
    await db.update(dataConnections).set({
      name: input.name,
      config,
      credentials: input.credentials ? encryptConnectorCredentials(input.credentials) : undefined,
      refreshSchedule: input.refreshSchedule,
      refreshEnabled: input.refreshEnabled,
      isActive: input.isActive,
    }).where(eq(dataConnections.id, input.id));
    return { ok: true };
  }),

  testConnection: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const connection = await getConnection(input.id, ctx.auth.user!.id);
    return testConnectorConnection(connection);
  }),

  refreshConnection: authedMutation.input(z.object({
    id: z.string(),
    datasetId: z.string(),
    mode: z.enum(["full", "incremental"]).default("full"),
    idempotencyKey: z.string().min(8).max(200).optional(),
  })).mutation(async ({ input, ctx }) => {
    const connection = await getConnection(input.id, ctx.auth.user!.id);
    const dataset = await getAuthorizedDataset(input.datasetId, ctx.auth.user!.id);
    try {
      return await queueConnectorIngestion({
        connection,
        dataset,
        mode: input.mode,
        trigger: "manual",
        requestedBy: ctx.auth.user!.id,
        idempotencyKey: input.idempotencyKey,
      });
    } catch (error) {
      if (error instanceof ConnectorError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  }),

  ingestionHistory: authedQuery.input(z.object({
    connectionId: z.string(),
    limit: z.number().int().min(1).max(100).default(25),
    offset: z.number().int().min(0).max(10_000).default(0),
  })).query(async ({ input, ctx }) => {
    await getConnection(input.connectionId, ctx.auth.user!.id);
    return getDb().select().from(connectorIngestions)
      .where(eq(connectorIngestions.connectionId, input.connectionId))
      .orderBy(desc(connectorIngestions.createdAt)).limit(input.limit).offset(input.offset);
  }),

  deleteConnection: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getConnection(input.id, ctx.auth.user!.id);
    await db.update(dataConnections).set({ isActive: false, refreshEnabled: false })
      .where(eq(dataConnections.id, input.id));
    return { ok: true };
  }),

  datasets: authedQuery.input(z.object({
    organizationId: z.string(),
    workspaceId: z.string().optional(),
  })).query(async ({ input, ctx }) => {
    const db = getDb();
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    const conditions = [eq(datasets.organizationId, input.organizationId)];
    if (input.workspaceId) conditions.push(eq(datasets.workspaceId, input.workspaceId));
    return db.select().from(datasets).where(and(...conditions)).orderBy(desc(datasets.createdAt));
  }),

  createDataset: authedMutation.input(z.object({
    name: z.string().trim().min(1).max(255),
    description: z.string().max(10_000).optional(),
    sourceType: z.enum(["file", "database", "api", "connection"]),
    sourceId: z.string().optional(),
    schema: z.record(z.string(), z.unknown()).optional(),
    rowCount: z.number().int().min(0).optional(),
    columnCount: z.number().int().min(0).optional(),
    tags: z.array(z.string().max(100)).max(50).optional(),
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
    name: z.string().trim().min(1).max(255).optional(),
    description: z.string().max(10_000).optional(),
    tags: z.array(z.string().max(100)).max(50).optional(),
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

  datasetPreview: authedQuery.input(z.object({
    id: z.string(),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).max(10_000).default(0),
    snapshotId: z.string().optional(),
  })).query(async ({ input, ctx }) => {
    const dataset = await getAuthorizedDataset(input.id, ctx.auth.user!.id);
    const snapshotId = input.snapshotId ?? dataset.currentSnapshotId;
    if (!snapshotId) return { snapshotId: null, rows: [], limit: input.limit, offset: input.offset };
    const [snapshot] = await getDb().select().from(datasetSnapshots).where(and(
      eq(datasetSnapshots.id, snapshotId), eq(datasetSnapshots.datasetId, dataset.id),
    )).limit(1);
    if (!snapshot) throw new TRPCError({ code: "NOT_FOUND", message: "Dataset snapshot not found" });
    const rows = await getDb().select({ rowIndex: datasetRows.rowIndex, data: datasetRows.data })
      .from(datasetRows).where(and(eq(datasetRows.snapshotId, snapshotId), eq(datasetRows.datasetId, dataset.id)))
      .orderBy(asc(datasetRows.rowIndex)).limit(input.limit).offset(input.offset);
    return { snapshotId, version: snapshot.version, rows, limit: input.limit, offset: input.offset };
  }),

  datasetVersions: authedQuery.input(z.object({
    id: z.string(),
    limit: z.number().int().min(1).max(100).default(25),
  })).query(async ({ input, ctx }) => {
    const dataset = await getAuthorizedDataset(input.id, ctx.auth.user!.id);
    return getDb().select({
      id: datasetSnapshots.id,
      ingestionId: datasetSnapshots.ingestionId,
      version: datasetSnapshots.version,
      mode: datasetSnapshots.mode,
      rowCount: datasetSnapshots.rowCount,
      columnCount: datasetSnapshots.columnCount,
      schema: datasetSnapshots.schema,
      checksum: datasetSnapshots.checksum,
      createdAt: datasetSnapshots.createdAt,
    }).from(datasetSnapshots).where(eq(datasetSnapshots.datasetId, dataset.id))
      .orderBy(desc(datasetSnapshots.version)).limit(input.limit);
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
