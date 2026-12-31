import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { backgroundJobs, notifications, projectTasks, projects, workflowExecutionSteps, workflowExecutions, workflows } from "../../db/schema";
import { getDb } from "../../api/queries/connection";
import { cancelWorkflowExecution, enqueueWorkflow, recoverStaleJobs, retryWorkflowExecution, runWorkerCycle, scheduleDueWorkflows, validateCronExpression } from "../../api/services/jobs";

const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function waitFor<T>(read: () => Promise<T>, predicate: (value: T) => boolean) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const value = await read();
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return read();
}

describe.skipIf(!runIntegration).sequential("durable jobs and workflow execution", () => {
  let userId: string;
  let organizationId: string;
  let workspaceId: string;
  let projectId: string;

  beforeAll(async () => {
    const response = await fetch("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `jobs-${runId}@example.com`, password: "NexusOS-Jobs-Test!",
        name: "Jobs Test", organizationName: `Jobs ${runId}`,
      }),
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    userId = body.user.id;
    organizationId = body.organization.organizationId;
    workspaceId = body.organization.workspaceId;
    projectId = createId();
    await getDb().insert(projects).values({
      id: projectId, organizationId, workspaceId, name: "Durable automation", createdBy: userId,
    });
  });

  it("suppresses duplicate execution and persists real action steps once", async () => {
    const workflowId = createId();
    await getDb().insert(workflows).values({
      id: workflowId, name: "Transactional actions", definition: { steps: [
        { id: "notify", type: "notification", config: { title: "Durable notification", userId } },
        { id: "task", type: "create_task", config: { projectId, title: "Durable task" } },
      ] }, trigger: "manual", organizationId, workspaceId, createdBy: userId,
    });
    const [workflow] = await getDb().select().from(workflows).where(eq(workflows.id, workflowId)).limit(1);
    const key = `idempotent-${runId}`;
    const first = await enqueueWorkflow({ workflow, mode: "execute", idempotencyKey: key, createdBy: userId });
    const replay = await enqueueWorkflow({ workflow, mode: "execute", idempotencyKey: key, createdBy: userId });
    expect(replay.execution.id).toBe(first.execution.id);
    expect(replay.created).toBe(false);

    const execution = await waitFor(
      () => getDb().select().from(workflowExecutions).where(eq(workflowExecutions.id, first.execution.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "completed",
    );
    expect(execution.status).toBe("completed");
    await runWorkerCycle();
    const steps = await getDb().select().from(workflowExecutionSteps).where(eq(workflowExecutionSteps.executionId, execution.id));
    expect(steps.map((step) => step.status)).toEqual(["completed", "completed"]);
    expect(await getDb().select().from(notifications).where(and(eq(notifications.organizationId, organizationId), eq(notifications.title, "Durable notification")))).toHaveLength(1);
    expect(await getDb().select().from(projectTasks).where(and(eq(projectTasks.projectId, projectId), eq(projectTasks.title, "Durable task")))).toHaveLength(1);
  });

  it("deduplicates cron schedules and rejects invalid expressions", async () => {
    expect(validateCronExpression("*/5 * * * *")).toBe(true);
    expect(validateCronExpression("not a cron")).toBe(false);
    const workflowId = createId();
    await getDb().insert(workflows).values({
      id: workflowId, name: "Scheduled workflow", definition: { steps: [] }, trigger: "scheduled",
      schedule: "* * * * *", isActive: true, organizationId, workspaceId, createdBy: userId,
    });
    const now = new Date("2026-12-31T12:00:30.000Z");
    await scheduleDueWorkflows(now);
    await scheduleDueWorkflows(now);
    await getDb().update(workflows).set({ isActive: false }).where(eq(workflows.id, workflowId));
    const executions = await getDb().select().from(workflowExecutions).where(eq(workflowExecutions.workflowId, workflowId));
    expect(executions).toHaveLength(1);
    expect(executions[0].idempotencyKey).toBe(`schedule:${workflowId}:2026-12-31T12:00:00.000Z`);
  });

  it("backs off retries, dead-letters exhaustion, and recovers manually", async () => {
    const workflowId = createId();
    await getDb().insert(workflows).values({
      id: workflowId, name: "Failing workflow", definition: { steps: [{ id: "bad", type: "unsupported_action" }] },
      trigger: "manual", organizationId, workspaceId, createdBy: userId,
    });
    const [workflow] = await getDb().select().from(workflows).where(eq(workflows.id, workflowId)).limit(1);
    const queued = await enqueueWorkflow({ workflow, mode: "execute", idempotencyKey: `failure-${runId}`, maxAttempts: 2 });
    await runWorkerCycle();
    let jobs = await getDb().select().from(backgroundJobs).where(eq(backgroundJobs.idempotencyKey, `workflow:failure-${runId}`));
    expect(jobs[0].status).toBe("queued");
    expect(jobs[0].attempts).toBe(1);
    expect(jobs[0].runAt.getTime()).toBeGreaterThan(Date.now());

    await getDb().update(backgroundJobs).set({ runAt: new Date(Date.now() - 1000) }).where(eq(backgroundJobs.id, jobs[0].id));
    await runWorkerCycle();
    jobs = await getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, jobs[0].id));
    expect(jobs[0].status).toBe("dead_letter");
    const failed = await getDb().select().from(workflowExecutions).where(eq(workflowExecutions.id, queued.execution.id));
    expect(failed[0].status).toBe("failed");

    await getDb().update(workflows).set({ definition: { steps: [] } }).where(eq(workflows.id, workflowId));
    await retryWorkflowExecution(queued.execution.id);
    const recovered = await waitFor(
      () => getDb().select().from(workflowExecutions).where(eq(workflowExecutions.id, queued.execution.id)).limit(1).then((rows) => rows[0]),
      (value) => value.status === "completed",
    );
    expect(recovered.status).toBe("completed");
  });

  it("recovers stale worker leases", async () => {
    const id = createId();
    await getDb().insert(backgroundJobs).values({
      id, type: "unsupported", payload: {}, idempotencyKey: `stale-${runId}`,
      status: "running", attempts: 1, lockedAt: new Date(Date.now() - 10 * 60 * 1000), lockedBy: "dead-worker",
    });
    await recoverStaleJobs();
    const [job] = await getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, id)).limit(1);
    expect(job.status).toBe("queued");
    expect(job.lockedBy).toBeNull();
  });

  it("cancels queued execution without running its actions", async () => {
    const workflowId = createId();
    await getDb().insert(workflows).values({
      id: workflowId, name: "Cancellation", definition: { steps: [] }, trigger: "manual",
      organizationId, workspaceId, createdBy: userId,
    });
    const [workflow] = await getDb().select().from(workflows).where(eq(workflows.id, workflowId)).limit(1);
    const queued = await enqueueWorkflow({ workflow, mode: "execute", runAt: new Date(Date.now() + 3600000) });
    await cancelWorkflowExecution(queued.execution.id);
    const [execution] = await getDb().select().from(workflowExecutions).where(eq(workflowExecutions.id, queued.execution.id)).limit(1);
    expect(execution.status).toBe("cancelled");
    expect(execution.cancelRequestedAt).toBeTruthy();
  });
});
