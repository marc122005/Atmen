import { z } from "zod";

import { TaskPriority, TaskStatus } from "../../generated/prisma/enums";

/** Where a task can be, in the order of the columns. */
export const TASK_COLUMNS = Object.values(TaskStatus);

export const taskIdSchema = z.object({ taskId: z.uuid() });

export const taskDetailsSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1_000),
  status: z.enum(TaskStatus),
  priority: z.enum(TaskPriority),
  assigneeId: z.uuid().nullable(),
  /** A date in Cairo, or "" for none. */
  dueOn: z.union([z.literal(""), z.iso.date()]),
});
export type TaskDetails = z.infer<typeof taskDetailsSchema>;

export const saveTaskSchema = taskDetailsSchema.extend({
  /** Null for a new one. */
  taskId: z.uuid().nullable(),
});
export type SavedTask = z.infer<typeof saveTaskSchema>;

export const moveTaskSchema = taskIdSchema.extend({
  status: z.enum(TaskStatus),
});
export type TaskMove = z.infer<typeof moveTaskSchema>;
