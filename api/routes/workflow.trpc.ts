import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { backgroundJobs, workflows, workflowExecutionSteps, workflowExecutions } from "@db/schema";
import { and, eq, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import {
  assertOrganizationMember,
  assertWorkspaceAccess,
} from "../services/tenant";
import { cancelWorkflowExecution, enqueueWorkflow, retryWorkflowExecution, validateCronExpression } from "../services/jobs";

async function findAuthorizedWorkflow(workflowId: string, userId: string) {
  const [workflow] = await getDb()
    .select()
    .from(workflows)
    .where(eq(workflows.id, workflowId))
    .limit(1);
  if (!workflow)
    throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
  await assertOrganizationMember(userId, workflow.organizationId);
  return workflow;
}

async function findAuthorizedExecution(executionId: string, userId: string) {
  const [execution] = await getDb().select().from(workflowExecutions)
    .where(eq(workflowExecutions.id, executionId)).limit(1);
  if (!execution) throw new TRPCError({ code: "NOT_FOUND", message: "Workflow execution not found" });
  await findAuthorizedWorkflow(execution.workflowId, userId);
  return execution;
}

export const workflowRouter = createRouter({
  list: authedQuery
    .input(
      z.object({
        organizationId: z.string(),
      }),
    )
    .query(async ({ input, ctx }) => {
      await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
      const db = getDb();
      return db
        .select()
        .from(workflows)
        .where(eq(workflows.organizationId, input.organizationId))
        .orderBy(desc(workflows.createdAt));
    }),

  get: authedQuery
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .query(async ({ input, ctx }) => {
      const workflow = await findAuthorizedWorkflow(
        input.id,
        ctx.auth.user!.id,
      );
      const executions = await getDb()
        .select()
        .from(workflowExecutions)
        .where(eq(workflowExecutions.workflowId, input.id))
        .orderBy(desc(workflowExecutions.createdAt))
        .limit(20);
      return { workflow, executions };
    }),

  create: authedMutation
    .input(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        definition: z.record(z.string(), z.unknown()),
        trigger: z.enum([
          "manual",
          "scheduled",
          "event",
          "webhook",
          "threshold",
        ]),
        schedule: z.string().optional(),
        organizationId: z.string(),
        workspaceId: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await assertWorkspaceAccess(
        ctx.auth.user!.id,
        input.organizationId,
        input.workspaceId,
      );
      if (input.trigger === "scheduled" && (!input.schedule || !validateCronExpression(input.schedule))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A valid cron schedule is required" });
      }
      const db = getDb();
      const id = createId();
      await db.insert(workflows).values({
        id,
        ...input,
        createdBy: ctx.auth.user!.id,
      });
      return { id };
    }),

  update: authedMutation
    .input(
      z.object({
        id: z.string(),
        name: z.string().optional(),
        description: z.string().optional(),
        definition: z.record(z.string(), z.unknown()).optional(),
        trigger: z
          .enum(["manual", "scheduled", "event", "webhook", "threshold"])
          .optional(),
        schedule: z.string().optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const workflow = await findAuthorizedWorkflow(input.id, ctx.auth.user!.id);
      const trigger = input.trigger ?? workflow.trigger;
      const schedule = input.schedule ?? workflow.schedule;
      if (trigger === "scheduled" && (!schedule || !validateCronExpression(schedule))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A valid cron schedule is required" });
      }
      const db = getDb();
      const { id, ...data } = input;
      await db.update(workflows).set(data).where(eq(workflows.id, id));
      return { ok: true };
    }),

  execute: authedMutation
    .input(
      z.object({
        id: z.string(),
        input: z.record(z.string(), z.unknown()).optional(),
        mode: z.enum(["execute", "simulate"]).default("execute"),
        idempotencyKey: z.string().min(8).max(255).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const workflow = await findAuthorizedWorkflow(input.id, ctx.auth.user!.id);
      const { execution, created } = await enqueueWorkflow({
        workflow,
        mode: input.mode,
        payload: input.input,
        idempotencyKey: input.idempotencyKey,
        createdBy: ctx.auth.user!.id,
      });
      return { executionId: execution.id, status: execution.status, idempotentReplay: !created };
    }),

  executions: authedQuery
    .input(
      z.object({
        workflowId: z.string(),
      }),
    )
    .query(async ({ input, ctx }) => {
      await findAuthorizedWorkflow(input.workflowId, ctx.auth.user!.id);
      const db = getDb();
      return db
        .select()
        .from(workflowExecutions)
        .where(eq(workflowExecutions.workflowId, input.workflowId))
        .orderBy(desc(workflowExecutions.createdAt));
    }),

  executionSteps: authedQuery.input(z.object({ executionId: z.string() })).query(async ({ input, ctx }) => {
    await findAuthorizedExecution(input.executionId, ctx.auth.user!.id);
    return getDb().select().from(workflowExecutionSteps)
      .where(eq(workflowExecutionSteps.executionId, input.executionId))
      .orderBy(workflowExecutionSteps.createdAt);
  }),

  cancelExecution: authedMutation.input(z.object({ executionId: z.string() })).mutation(async ({ input, ctx }) => {
    await findAuthorizedExecution(input.executionId, ctx.auth.user!.id);
    await cancelWorkflowExecution(input.executionId);
    return { ok: true };
  }),

  retryExecution: authedMutation.input(z.object({ executionId: z.string() })).mutation(async ({ input, ctx }) => {
    await findAuthorizedExecution(input.executionId, ctx.auth.user!.id);
    const result = await retryWorkflowExecution(input.executionId);
    return { jobId: result.job.id, status: result.job.status };
  }),

  jobs: authedQuery.input(z.object({ organizationId: z.string() })).query(async ({ input, ctx }) => {
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    return getDb().select().from(backgroundJobs)
      .where(and(eq(backgroundJobs.organizationId, input.organizationId)))
      .orderBy(desc(backgroundJobs.createdAt)).limit(100);
  }),
});
