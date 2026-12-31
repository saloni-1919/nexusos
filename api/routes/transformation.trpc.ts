import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";
import { getOperationalData } from "../services/operationalData";
import { runPipeline } from "../services/transformationEngine";
import { transformationExecutions, transformationPipelines } from "@db/schema";
import { pipelineDefinitionSchema, type PipelineDefinition } from "@contracts/transformation";
import type { DataSource } from "@contracts/bi";

async function getPipeline(id: string, userId: string) {
  const [pipeline] = await getDb().select().from(transformationPipelines).where(eq(transformationPipelines.id, id)).limit(1);
  if (!pipeline) throw new TRPCError({ code: "NOT_FOUND", message: "Pipeline not found" });
  await assertOrganizationMember(userId, pipeline.organizationId);
  return pipeline;
}

export const transformationRouter = createRouter({
  list: authedQuery.input(z.object({ organizationId: z.string().min(1), workspaceId: z.string().optional() })).query(async ({ input, ctx }) => {
    if (input.workspaceId) {
      await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    } else {
      await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    }
    const conditions = [eq(transformationPipelines.organizationId, input.organizationId)];
    if (input.workspaceId) conditions.push(eq(transformationPipelines.workspaceId, input.workspaceId));
    return getDb().select({
      id: transformationPipelines.id,
      name: transformationPipelines.name,
      description: transformationPipelines.description,
      schedule: transformationPipelines.schedule,
      isActive: transformationPipelines.isActive,
      updatedAt: transformationPipelines.updatedAt,
    }).from(transformationPipelines).where(and(...conditions)).orderBy(desc(transformationPipelines.updatedAt));
  }),

  get: authedQuery.input(z.object({ id: z.string().min(1) })).query(async ({ input, ctx }) => {
    const pipeline = await getPipeline(input.id, ctx.auth.user!.id);
    return { ...pipeline, definition: pipelineDefinitionSchema.parse(pipeline.definition) };
  }),

  create: authedMutation.input(z.object({
    name: z.string().min(1).max(160),
    description: z.string().max(2000).optional(),
    definition: pipelineDefinitionSchema,
    schedule: z.string().max(100).optional(),
    organizationId: z.string().min(1),
    workspaceId: z.string().min(1),
  })).mutation(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const id = createId();
    await getDb().insert(transformationPipelines).values({ ...input, id, createdBy: ctx.auth.user!.id });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string().min(1),
    name: z.string().min(1).max(160).optional(),
    description: z.string().max(2000).optional(),
    definition: pipelineDefinitionSchema.optional(),
    schedule: z.string().max(100).optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    await getPipeline(input.id, ctx.auth.user!.id);
    const { id, ...data } = input;
    await getDb().update(transformationPipelines).set(data).where(eq(transformationPipelines.id, id));
    return { ok: true };
  }),

  remove: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    await getPipeline(input.id, ctx.auth.user!.id);
    await getDb().delete(transformationPipelines).where(eq(transformationPipelines.id, input.id));
    return { ok: true };
  }),

  preview: authedMutation.input(z.object({
    organizationId: z.string().min(1),
    definition: pipelineDefinitionSchema,
  })).mutation(async ({ input, ctx }) => {
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    const started = Date.now();
    const rows = await runPipeline(input.definition, (source) => getOperationalData(source as DataSource, input.organizationId));
    return { rows: rows.slice(0, 200), rowCount: rows.length, durationMs: Date.now() - started };
  }),

  execute: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    const pipeline = await getPipeline(input.id, ctx.auth.user!.id);
    const executionId = createId();
    const db = getDb();
    await db.insert(transformationExecutions).values({ id: executionId, pipelineId: input.id, organizationId: pipeline.organizationId });
    const started = Date.now();
    try {
      const definition = pipelineDefinitionSchema.parse(pipeline.definition) as PipelineDefinition;
      const rows = await runPipeline(definition, (source) => getOperationalData(source as DataSource, pipeline.organizationId));
      await db.update(transformationExecutions).set({
        status: "completed",
        rowCount: rows.length,
        durationMs: Date.now() - started,
        output: rows.slice(0, 200),
        completedAt: new Date(),
      }).where(eq(transformationExecutions.id, executionId));
      return { executionId, status: "completed" as const, rows: rows.slice(0, 200), rowCount: rows.length, durationMs: Date.now() - started };
    } catch (error) {
      await db.update(transformationExecutions).set({
        status: "failed",
        durationMs: Date.now() - started,
        error: error instanceof Error ? error.message : "Pipeline execution failed",
        completedAt: new Date(),
      }).where(eq(transformationExecutions.id, executionId));
      throw error;
    }
  }),

  executions: authedQuery.input(z.object({ pipelineId: z.string().min(1) })).query(async ({ input, ctx }) => {
    await getPipeline(input.pipelineId, ctx.auth.user!.id);
    return getDb().select({
      id: transformationExecutions.id,
      status: transformationExecutions.status,
      rowCount: transformationExecutions.rowCount,
      durationMs: transformationExecutions.durationMs,
      error: transformationExecutions.error,
      startedAt: transformationExecutions.startedAt,
      completedAt: transformationExecutions.completedAt,
    }).from(transformationExecutions).where(eq(transformationExecutions.pipelineId, input.pipelineId))
      .orderBy(desc(transformationExecutions.startedAt)).limit(50);
  }),
});
