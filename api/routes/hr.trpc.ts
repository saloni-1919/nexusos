import { z } from "zod";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { authedMutation, authedQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";
import { createNotification } from "../services/notifications";
import { departments, employees, projects, projectTasks } from "@db/schema";
import { employeeStatusSchema, employmentTypeSchema, projectStatusSchema, taskPrioritySchema, taskStatusSchema } from "@contracts/hr";

const workspaceInput = z.object({ organizationId: z.string().min(1), workspaceId: z.string().min(1) });
const dateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();

async function getEmployee(id: string, userId: string) {
  const [employee] = await getDb().select().from(employees).where(eq(employees.id, id)).limit(1);
  if (!employee) throw new TRPCError({ code: "NOT_FOUND", message: "Employee not found" });
  await assertOrganizationMember(userId, employee.organizationId);
  return employee;
}

async function getProject(id: string, userId: string) {
  const [project] = await getDb().select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  await assertOrganizationMember(userId, project.organizationId);
  return project;
}

async function assertDepartment(id: string | undefined, organizationId: string, workspaceId: string) {
  if (!id) return;
  const [department] = await getDb().select({ id: departments.id }).from(departments).where(and(
    eq(departments.id, id), eq(departments.organizationId, organizationId), eq(departments.workspaceId, workspaceId),
  )).limit(1);
  if (!department) throw new TRPCError({ code: "BAD_REQUEST", message: "Department is not in this workspace" });
}

async function assertAssignee(id: string | undefined, organizationId: string, workspaceId: string) {
  if (!id) return null;
  const [employee] = await getDb().select({ id: employees.id, userId: employees.userId, name: employees.name }).from(employees).where(and(
    eq(employees.id, id), eq(employees.organizationId, organizationId), eq(employees.workspaceId, workspaceId),
  )).limit(1);
  if (!employee) throw new TRPCError({ code: "BAD_REQUEST", message: "Assignee is not in this workspace" });
  return employee;
}

export const hrRouter = createRouter({
  departments: authedQuery.input(workspaceInput).query(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    return getDb().select().from(departments).where(and(
      eq(departments.organizationId, input.organizationId), eq(departments.workspaceId, input.workspaceId),
    )).orderBy(asc(departments.name));
  }),

  createDepartment: authedMutation.input(workspaceInput.extend({
    name: z.string().trim().min(1).max(160), description: z.string().max(2000).optional(),
  })).mutation(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const id = createId();
    await getDb().insert(departments).values({ ...input, id });
    return { id };
  }),

  employees: authedQuery.input(workspaceInput).query(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    return getDb().select({
      id: employees.id, name: employees.name, email: employees.email, jobTitle: employees.jobTitle,
      departmentId: employees.departmentId, departmentName: departments.name, employmentType: employees.employmentType,
      status: employees.status, startDate: employees.startDate, userId: employees.userId, createdAt: employees.createdAt,
    }).from(employees).leftJoin(departments, eq(employees.departmentId, departments.id)).where(and(
      eq(employees.organizationId, input.organizationId), eq(employees.workspaceId, input.workspaceId),
    )).orderBy(asc(employees.name));
  }),

  createEmployee: authedMutation.input(workspaceInput.extend({
    name: z.string().trim().min(1).max(255), email: z.string().trim().email().max(255),
    jobTitle: z.string().trim().min(1).max(160), departmentId: z.string().optional(),
    employmentType: employmentTypeSchema.default("full_time"), startDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    await assertDepartment(input.departmentId, input.organizationId, input.workspaceId);
    const id = createId();
    await getDb().insert(employees).values({ ...input, id });
    return { id };
  }),

  updateEmployee: authedMutation.input(z.object({
    id: z.string().min(1), name: z.string().trim().min(1).max(255).optional(),
    jobTitle: z.string().trim().min(1).max(160).optional(), departmentId: z.string().nullable().optional(),
    status: employeeStatusSchema.optional(), employmentType: employmentTypeSchema.optional(), startDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    const employee = await getEmployee(input.id, ctx.auth.user!.id);
    await assertDepartment(input.departmentId ?? undefined, employee.organizationId, employee.workspaceId);
    const { id, ...data } = input;
    await getDb().update(employees).set(data).where(eq(employees.id, id));
    return { ok: true };
  }),

  removeEmployee: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    const employee = await getEmployee(input.id, ctx.auth.user!.id);
    await getDb().transaction(async (tx) => {
      await tx.update(projectTasks).set({ assigneeId: null }).where(eq(projectTasks.assigneeId, employee.id));
      await tx.delete(employees).where(eq(employees.id, employee.id));
    });
    return { ok: true };
  }),

  projects: authedQuery.input(workspaceInput).query(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    return getDb().select().from(projects).where(and(
      eq(projects.organizationId, input.organizationId), eq(projects.workspaceId, input.workspaceId),
    )).orderBy(desc(projects.updatedAt));
  }),

  createProject: authedMutation.input(workspaceInput.extend({
    name: z.string().trim().min(1).max(200), description: z.string().max(4000).optional(),
    status: projectStatusSchema.default("planning"), startDate: dateInput, dueDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const id = createId();
    await getDb().insert(projects).values({ ...input, id, createdBy: ctx.auth.user!.id });
    return { id };
  }),

  updateProject: authedMutation.input(z.object({
    id: z.string().min(1), name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(4000).optional(), status: projectStatusSchema.optional(),
    startDate: dateInput, dueDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    await getProject(input.id, ctx.auth.user!.id);
    const { id, ...data } = input;
    await getDb().update(projects).set(data).where(eq(projects.id, id));
    return { ok: true };
  }),

  removeProject: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    const project = await getProject(input.id, ctx.auth.user!.id);
    await getDb().transaction(async (tx) => {
      await tx.delete(projectTasks).where(eq(projectTasks.projectId, project.id));
      await tx.delete(projects).where(eq(projects.id, project.id));
    });
    return { ok: true };
  }),

  tasks: authedQuery.input(z.object({ projectId: z.string().min(1) })).query(async ({ input, ctx }) => {
    await getProject(input.projectId, ctx.auth.user!.id);
    return getDb().select({
      id: projectTasks.id, projectId: projectTasks.projectId, title: projectTasks.title,
      description: projectTasks.description, status: projectTasks.status, priority: projectTasks.priority,
      assigneeId: projectTasks.assigneeId, assigneeName: employees.name, dueDate: projectTasks.dueDate,
      position: projectTasks.position, createdAt: projectTasks.createdAt, updatedAt: projectTasks.updatedAt,
    }).from(projectTasks).leftJoin(employees, eq(projectTasks.assigneeId, employees.id))
      .where(eq(projectTasks.projectId, input.projectId))
      .orderBy(asc(projectTasks.status), asc(projectTasks.position), asc(projectTasks.createdAt));
  }),

  createTask: authedMutation.input(z.object({
    projectId: z.string().min(1), title: z.string().trim().min(1).max(240),
    description: z.string().max(5000).optional(), status: taskStatusSchema.default("todo"),
    priority: taskPrioritySchema.default("medium"), assigneeId: z.string().optional(), dueDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    const project = await getProject(input.projectId, ctx.auth.user!.id);
    const assignee = await assertAssignee(input.assigneeId, project.organizationId, project.workspaceId);
    const id = createId();
    const db = getDb();
    const [next] = await db.select({ position: sql<number>`coalesce(max(${projectTasks.position}), -1) + 1` })
      .from(projectTasks).where(and(eq(projectTasks.projectId, project.id), eq(projectTasks.status, input.status)));
    await db.insert(projectTasks).values({
      ...input, id, organizationId: project.organizationId, workspaceId: project.workspaceId,
      position: next?.position ?? 0, createdBy: ctx.auth.user!.id,
    });
    if (assignee?.userId && assignee.userId !== ctx.auth.user!.id) {
      await createNotification({
        userId: assignee.userId, organizationId: project.organizationId, type: "info", category: "project",
        title: `Task assigned: ${input.title}`, body: `You were assigned a task in ${project.name}.`, actionUrl: "/people",
      });
    }
    return { id };
  }),

  updateTask: authedMutation.input(z.object({
    id: z.string().min(1), title: z.string().trim().min(1).max(240).optional(),
    description: z.string().max(5000).optional(), priority: taskPrioritySchema.optional(),
    assigneeId: z.string().nullable().optional(), dueDate: dateInput,
  })).mutation(async ({ input, ctx }) => {
    const [task] = await getDb().select().from(projectTasks).where(eq(projectTasks.id, input.id)).limit(1);
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
    await getProject(task.projectId, ctx.auth.user!.id);
    const assignee = await assertAssignee(input.assigneeId ?? undefined, task.organizationId, task.workspaceId);
    const { id, ...data } = input;
    await getDb().update(projectTasks).set(data).where(eq(projectTasks.id, id));
    if (assignee?.userId && assignee.userId !== ctx.auth.user!.id && assignee.id !== task.assigneeId) {
      await createNotification({
        userId: assignee.userId, organizationId: task.organizationId, type: "info", category: "project",
        title: `Task assigned: ${data.title ?? task.title}`, body: "A project task was assigned to you.", actionUrl: "/people",
      });
    }
    return { ok: true };
  }),

  moveTask: authedMutation.input(z.object({ id: z.string().min(1), status: taskStatusSchema })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [task] = await db.select().from(projectTasks).where(eq(projectTasks.id, input.id)).limit(1);
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
    await getProject(task.projectId, ctx.auth.user!.id);
    if (task.status !== input.status) {
      const [next] = await db.select({ position: sql<number>`coalesce(max(${projectTasks.position}), -1) + 1` })
        .from(projectTasks).where(and(eq(projectTasks.projectId, task.projectId), eq(projectTasks.status, input.status)));
      await db.update(projectTasks).set({ status: input.status, position: next?.position ?? 0 }).where(eq(projectTasks.id, input.id));
    }
    return { ok: true };
  }),

  removeTask: authedMutation.input(z.object({ id: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [task] = await db.select().from(projectTasks).where(eq(projectTasks.id, input.id)).limit(1);
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
    await getProject(task.projectId, ctx.auth.user!.id);
    await db.delete(projectTasks).where(eq(projectTasks.id, input.id));
    return { ok: true };
  }),
});
