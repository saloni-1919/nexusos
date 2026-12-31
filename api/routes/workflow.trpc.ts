import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { workflows, workflowExecutions } from "@db/schema";
import { eq, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import {
  assertOrganizationMember,
  assertWorkspaceAccess,
} from "../services/tenant";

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
      await findAuthorizedWorkflow(input.id, ctx.auth.user!.id);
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
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await findAuthorizedWorkflow(input.id, ctx.auth.user!.id);
      const db = getDb();

      const execId = createId();
      await db.insert(workflowExecutions).values({
        id: execId,
        workflowId: input.id,
        status: "running",
        input: input.input,
        startedAt: new Date(),
      });

      // The current runner is explicitly a simulation; it performs no external actions.
      await new Promise((r) => setTimeout(r, 500));
      await db
        .update(workflowExecutions)
        .set({
          status: "completed",
          completedAt: new Date(),
          output: {
            simulated: true,
            message: "Simulation completed; no external actions were performed",
          },
        })
        .where(eq(workflowExecutions.id, execId));

      return { executionId: execId, status: "completed" };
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
});
