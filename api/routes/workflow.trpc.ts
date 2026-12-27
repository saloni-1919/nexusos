import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { workflows, workflowExecutions } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const workflowRouter = createRouter({
  list: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(workflows).where(eq(workflows.organizationId, input.organizationId)).orderBy(desc(workflows.createdAt));
  }),

  get: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const [wf] = await db.select().from(workflows).where(eq(workflows.id, input.id)).limit(1);
    if (!wf) throw new Error("Workflow not found");
    const executions = await db.select().from(workflowExecutions).where(eq(workflowExecutions.workflowId, input.id)).orderBy(desc(workflowExecutions.createdAt)).limit(20);
    return { workflow: wf, executions };
  }),

  create: authedMutation.input(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    definition: z.record(z.unknown()),
    trigger: z.enum(["manual", "scheduled", "event", "webhook", "threshold"]),
    schedule: z.string().optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const id = createId();
    await db.insert(workflows).values({
      id, ...input, createdBy: ctx.auth.user!.id,
    });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string(),
    name: z.string().optional(),
    description: z.string().optional(),
    definition: z.record(z.unknown()).optional(),
    trigger: z.enum(["manual", "scheduled", "event", "webhook", "threshold"]).optional(),
    schedule: z.string().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const { id, ...data } = input;
    await db.update(workflows).set(data).where(eq(workflows.id, id));
    return { ok: true };
  }),

  execute: authedMutation.input(z.object({
    id: z.string(),
    input: z.record(z.unknown()).optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [wf] = await db.select().from(workflows).where(eq(workflows.id, input.id)).limit(1);
    if (!wf) throw new Error("Workflow not found");

    const execId = createId();
    await db.insert(workflowExecutions).values({
      id: execId, workflowId: input.id, status: "running",
      input: input.input, startedAt: new Date(),
    });

    // Simulate execution
    await new Promise(r => setTimeout(r, 500));
    await db.update(workflowExecutions).set({
      status: "completed", completedAt: new Date(),
      output: { message: "Workflow executed successfully", stepsCompleted: 3 },
    }).where(eq(workflowExecutions.id, execId));

    return { executionId: execId, status: "completed" };
  }),

  executions: authedQuery.input(z.object({
    workflowId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(workflowExecutions).where(eq(workflowExecutions.workflowId, input.workflowId)).orderBy(desc(workflowExecutions.createdAt));
  }),
});
