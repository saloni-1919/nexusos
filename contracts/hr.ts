import { z } from "zod";

export const taskStatusSchema = z.enum(["backlog", "todo", "in_progress", "review", "done"]);
export const taskPrioritySchema = z.enum(["low", "medium", "high", "urgent"]);
export const projectStatusSchema = z.enum(["planning", "active", "on_hold", "completed"]);
export const employeeStatusSchema = z.enum(["active", "on_leave", "terminated"]);
export const employmentTypeSchema = z.enum(["full_time", "part_time", "contractor", "intern"]);

export const TASK_COLUMNS: { id: z.infer<typeof taskStatusSchema>; label: string }[] = [
  { id: "backlog", label: "Backlog" },
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;
export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type EmployeeStatus = z.infer<typeof employeeStatusSchema>;
export type EmploymentType = z.infer<typeof employmentTypeSchema>;
