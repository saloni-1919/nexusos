import { and, asc, eq, lte } from "drizzle-orm";
import { CronExpressionParser } from "cron-parser";
import { createId } from "@paralleldrive/cuid2";
import { backgroundJobs, notificationEvents, notifications, projectTasks, projects, workflowExecutionSteps, workflowExecutions, workflows } from "@db/schema";
import { getDb } from "../queries/connection";
import { randomToken } from "./crypto";
import { publishNotification, type RealtimeNotification } from "./notifications";
import { log } from "../lib/logger";
import { scheduleDueConnectors } from "./connectors";

type Job = typeof backgroundJobs.$inferSelect;
type Workflow = typeof workflows.$inferSelect;
type WorkflowDefinition = { steps?: WorkflowStep[]; nodes?: WorkflowStep[] };
type WorkflowStep = { id?: string; type?: string; action?: string; config?: Record<string, unknown> };

const workerId = `${process.pid}-${randomToken(6)}`;
const globalWorker = globalThis as typeof globalThis & {
  __nexusWorkerTimer?: ReturnType<typeof setInterval>;
  __nexusWorkerRunning?: boolean;
};

export function validateCronExpression(expression: string) {
  try {
    CronExpressionParser.parse(expression);
    return true;
  } catch {
    return false;
  }
}

export async function enqueueJob(input: {
  type: string;
  payload: Record<string, unknown>;
  organizationId?: string | null;
  workspaceId?: string | null;
  idempotencyKey: string;
  maxAttempts?: number;
  runAt?: Date;
  createdBy?: string | null;
}) {
  const db = getDb();
  const [existing] = await db.select().from(backgroundJobs)
    .where(eq(backgroundJobs.idempotencyKey, input.idempotencyKey)).limit(1);
  if (existing) return { job: existing, created: false };
  const id = createId();
  try {
    await db.insert(backgroundJobs).values({
      id,
      type: input.type,
      payload: input.payload,
      organizationId: input.organizationId,
      workspaceId: input.workspaceId,
      idempotencyKey: input.idempotencyKey,
      maxAttempts: input.maxAttempts ?? 5,
      runAt: input.runAt ?? new Date(),
      createdBy: input.createdBy,
    });
    const [job] = await db.select().from(backgroundJobs).where(eq(backgroundJobs.id, id)).limit(1);
    return { job, created: true };
  } catch (error) {
    const [duplicate] = await db.select().from(backgroundJobs)
      .where(eq(backgroundJobs.idempotencyKey, input.idempotencyKey)).limit(1);
    if (duplicate) return { job: duplicate, created: false };
    throw error;
  }
}

export async function enqueueWorkflow(input: {
  workflow: Workflow;
  mode: "execute" | "simulate";
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  createdBy?: string | null;
  runAt?: Date;
  maxAttempts?: number;
}) {
  const { workflow } = input;
  const idempotencyKey = input.idempotencyKey || `manual:${workflow.id}:${randomToken(12)}`;
  const db = getDb();
  const [existing] = await db.select().from(workflowExecutions)
    .where(eq(workflowExecutions.idempotencyKey, idempotencyKey)).limit(1);
  if (existing) return { execution: existing, created: false };

  const executionId = createId();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(workflowExecutions).values({
        id: executionId,
        workflowId: workflow.id,
        organizationId: workflow.organizationId,
        mode: input.mode,
        idempotencyKey,
        input: input.payload,
      });
      await tx.insert(backgroundJobs).values({
        id: createId(),
        type: "workflow.execute",
        payload: { executionId },
        organizationId: workflow.organizationId,
        workspaceId: workflow.workspaceId,
        idempotencyKey: `workflow:${idempotencyKey}`,
        runAt: input.runAt ?? new Date(),
        maxAttempts: input.maxAttempts ?? 5,
        createdBy: input.createdBy,
      });
    });
  } catch (error) {
    const [duplicate] = await db.select().from(workflowExecutions)
      .where(eq(workflowExecutions.idempotencyKey, idempotencyKey)).limit(1);
    if (duplicate) return { execution: duplicate, created: false };
    throw error;
  }
  const [execution] = await db.select().from(workflowExecutions).where(eq(workflowExecutions.id, executionId)).limit(1);
  return { execution, created: true };
}

function stepsFor(workflow: Workflow) {
  const definition = workflow.definition as WorkflowDefinition;
  const steps = Array.isArray(definition.steps) ? definition.steps : Array.isArray(definition.nodes) ? definition.nodes : [];
  return steps.slice(0, 100).map((step, index) => ({
    key: String(step.id || `step-${index + 1}`),
    action: String(step.action || step.type || "unknown"),
    config: step.config || {},
  }));
}

function text(config: Record<string, unknown>, key: string, fallback = "") {
  return typeof config[key] === "string" ? String(config[key]) : fallback;
}

async function executeWorkflowJob(job: Job) {
  const executionId = String(job.payload.executionId || "");
  const db = getDb();
  const [execution] = await db.select().from(workflowExecutions).where(eq(workflowExecutions.id, executionId)).limit(1);
  if (!execution) throw new Error("Workflow execution not found");
  if (execution.status === "cancelled") return { cancelled: true };
  const [workflow] = await db.select().from(workflows).where(eq(workflows.id, execution.workflowId)).limit(1);
  if (!workflow) throw new Error("Workflow not found");
  await db.update(workflowExecutions).set({
    status: "running",
    startedAt: execution.startedAt || new Date(),
    attempt: execution.attempt + 1,
    error: null,
  }).where(eq(workflowExecutions.id, executionId));

  const results: unknown[] = [];
  for (const step of stepsFor(workflow)) {
    const [current] = await db.select().from(workflowExecutions).where(eq(workflowExecutions.id, executionId)).limit(1);
    if (current.cancelRequestedAt) {
      await db.update(workflowExecutions).set({ status: "cancelled", completedAt: new Date() }).where(eq(workflowExecutions.id, executionId));
      return { cancelled: true };
    }
    const [existing] = await db.select().from(workflowExecutionSteps).where(and(
      eq(workflowExecutionSteps.executionId, executionId),
      eq(workflowExecutionSteps.stepKey, step.key),
    )).limit(1);
    if (existing?.status === "completed" || existing?.status === "skipped") {
      results.push(existing.output);
      continue;
    }

    let notification: RealtimeNotification | null = null;
    let notificationEventId = 0;
    try {
      const output = await db.transaction(async (tx) => {
        await tx.insert(workflowExecutionSteps).values({
          id: createId(), executionId, stepKey: step.key, actionType: step.action,
          status: "running", input: step.config, startedAt: new Date(),
        }).onDuplicateKeyUpdate({ set: { status: "running", startedAt: new Date(), error: null } });

        let result: Record<string, unknown>;
        if (execution.mode === "simulate") {
          result = { simulated: true, action: step.action, message: "Simulation completed; no action was performed" };
        } else if (["notification", "send_notification"].includes(step.action)) {
          const notificationId = createId();
          const userId = text(step.config, "userId", workflow.createdBy);
          const title = text(step.config, "title", `Workflow ${workflow.name} completed a step`);
          const body = text(step.config, "body") || null;
          const type = text(step.config, "type", "info") as RealtimeNotification["type"];
          const category = text(step.config, "category", "workflow");
          await tx.insert(notifications).values({
            id: notificationId, userId, organizationId: workflow.organizationId,
            type, category, title, body,
          });
          notification = { id: notificationId, userId, organizationId: workflow.organizationId, type, category, title, body: body || undefined, createdAt: new Date() };
          const [event] = await tx.insert(notificationEvents).values({
            notificationId,
            userId,
            organizationId: workflow.organizationId,
            payload: notification,
          }).$returningId();
          notificationEventId = event.id;
          result = { notificationId, notificationEventId: event.id };
        } else if (["create_task", "assign_task"].includes(step.action)) {
          const projectId = text(step.config, "projectId");
          if (!projectId) throw new Error("Task action requires projectId");
          const [project] = await tx.select().from(projects).where(and(
            eq(projects.id, projectId),
            eq(projects.organizationId, workflow.organizationId),
            eq(projects.workspaceId, workflow.workspaceId),
          )).limit(1);
          if (!project) throw new Error("Task project is not in the workflow workspace");
          const taskId = createId();
          const title = text(step.config, "title", `Workflow task: ${workflow.name}`);
          await tx.insert(projectTasks).values({
            id: taskId, projectId, organizationId: workflow.organizationId,
            workspaceId: workflow.workspaceId, title,
            description: text(step.config, "description") || null,
            assigneeId: text(step.config, "assigneeId") || null,
            createdBy: workflow.createdBy,
          });
          result = { taskId };
        } else {
          throw new Error(`Unsupported workflow action: ${step.action}`);
        }
        await tx.update(workflowExecutionSteps).set({
          status: "completed", output: result, completedAt: new Date(),
        }).where(and(eq(workflowExecutionSteps.executionId, executionId), eq(workflowExecutionSteps.stepKey, step.key)));
        return result;
      });
      if (notification) publishNotification(notification, notificationEventId);
      results.push(output);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Workflow step failed";
      await db.insert(workflowExecutionSteps).values({
        id: createId(), executionId, stepKey: step.key, actionType: step.action,
        status: "failed", input: step.config, error: message, completedAt: new Date(),
      }).onDuplicateKeyUpdate({ set: { status: "failed", error: message, completedAt: new Date() } });
      throw error;
    }
  }
  const output = { simulated: execution.mode === "simulate", steps: results };
  await db.update(workflowExecutions).set({
    status: "completed", output, completedAt: new Date(), error: null,
  }).where(eq(workflowExecutions.id, executionId));
  return output;
}

async function claimJob(): Promise<Job | null> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(backgroundJobs).where(and(
      eq(backgroundJobs.status, "queued"),
      lte(backgroundJobs.runAt, new Date()),
    )).orderBy(asc(backgroundJobs.priority), asc(backgroundJobs.runAt)).limit(1).for("update", { skipLocked: true });
    if (!job) return null;
    await tx.update(backgroundJobs).set({
      status: "running", attempts: job.attempts + 1, lockedAt: new Date(), lockedBy: workerId, lastError: null,
    }).where(eq(backgroundJobs.id, job.id));
    return { ...job, status: "running" as const, attempts: job.attempts + 1, lockedAt: new Date(), lockedBy: workerId };
  });
}

async function runClaimedJob(job: Job) {
  const db = getDb();
  try {
    let result: unknown;
    if (job.type === "workflow.execute") result = await executeWorkflowJob(job);
    else if (job.type === "connector.ingest") {
      const { executeConnectorIngestion } = await import("./connectors");
      result = await executeConnectorIngestion(job);
    } else throw new Error(`Unsupported background job type: ${job.type}`);
    await db.update(backgroundJobs).set({
      status: "completed", result, completedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null,
    }).where(eq(backgroundJobs.id, job.id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Background job failed";
    const exhausted = job.attempts >= job.maxAttempts;
    const retryAt = new Date(Date.now() + Math.min(60_000, 1000 * 2 ** Math.max(0, job.attempts - 1)));
    await db.update(backgroundJobs).set({
      status: exhausted ? "dead_letter" : "queued",
      runAt: exhausted ? job.runAt : retryAt,
      lockedAt: null,
      lockedBy: null,
      lastError: message,
      completedAt: exhausted ? new Date() : null,
    }).where(eq(backgroundJobs.id, job.id));
    if (job.type === "workflow.execute") {
      const executionId = String(job.payload.executionId || "");
      await db.update(workflowExecutions).set({
        status: exhausted ? "failed" : "pending",
        error: message,
        completedAt: exhausted ? new Date() : null,
      }).where(eq(workflowExecutions.id, executionId));
    }
    log.error("background job failed", { jobId: job.id, type: job.type, attempts: job.attempts, exhausted, error: message });
  }
}

export async function recoverStaleJobs(olderThanMs = 5 * 60 * 1000) {
  const threshold = new Date(Date.now() - olderThanMs);
  await getDb().update(backgroundJobs).set({ status: "queued", lockedAt: null, lockedBy: null, lastError: "Recovered stale worker lease" })
    .where(and(eq(backgroundJobs.status, "running"), lte(backgroundJobs.lockedAt, threshold)));
}

export async function scheduleDueWorkflows(now = new Date()) {
  const db = getDb();
  const scheduled = await db.select().from(workflows).where(and(eq(workflows.isActive, true), eq(workflows.trigger, "scheduled")));
  for (const workflow of scheduled) {
    if (!workflow.schedule || !validateCronExpression(workflow.schedule)) continue;
    const scheduledFor = CronExpressionParser.parse(workflow.schedule, { currentDate: now }).prev().toDate();
    await enqueueWorkflow({
      workflow,
      mode: "execute",
      idempotencyKey: `schedule:${workflow.id}:${scheduledFor.toISOString()}`,
      createdBy: workflow.createdBy,
      payload: { scheduledFor: scheduledFor.toISOString() },
    });
  }
}

export async function runWorkerCycle() {
  await recoverStaleJobs();
  await scheduleDueWorkflows();
  await scheduleDueConnectors();
  let processed = 0;
  while (processed < 10) {
    const job = await claimJob();
    if (!job) break;
    await runClaimedJob(job);
    processed += 1;
  }
  return processed;
}

export function startBackgroundWorker() {
  if (globalWorker.__nexusWorkerTimer) return;
  const tick = async () => {
    if (globalWorker.__nexusWorkerRunning) return;
    globalWorker.__nexusWorkerRunning = true;
    try { await runWorkerCycle(); }
    catch (error) { log.error("background worker cycle failed", { error: error instanceof Error ? error.message : String(error) }); }
    finally { globalWorker.__nexusWorkerRunning = false; }
  };
  globalWorker.__nexusWorkerTimer = setInterval(() => { void tick(); }, 2000);
  globalWorker.__nexusWorkerTimer.unref();
  void tick();
}

export async function cancelWorkflowExecution(executionId: string) {
  const db = getDb();
  await db.update(workflowExecutions).set({ cancelRequestedAt: new Date(), status: "cancelled", completedAt: new Date() })
    .where(eq(workflowExecutions.id, executionId));
}

export async function retryWorkflowExecution(executionId: string) {
  const db = getDb();
  const [execution] = await db.select().from(workflowExecutions).where(eq(workflowExecutions.id, executionId)).limit(1);
  if (!execution) throw new Error("Workflow execution not found");
  if (["pending", "running"].includes(execution.status)) throw new Error("Execution is already active");
  const [workflow] = await db.select().from(workflows).where(eq(workflows.id, execution.workflowId)).limit(1);
  if (!workflow) throw new Error("Workflow not found");
  await db.update(workflowExecutions).set({ status: "pending", error: null, completedAt: null, cancelRequestedAt: null })
    .where(eq(workflowExecutions.id, executionId));
  return enqueueJob({
    type: "workflow.execute",
    payload: { executionId },
    organizationId: workflow.organizationId,
    workspaceId: workflow.workspaceId,
    idempotencyKey: `workflow-retry:${executionId}:${randomToken(8)}`,
    createdBy: workflow.createdBy,
  });
}
