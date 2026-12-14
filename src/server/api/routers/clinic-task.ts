import "server-only";

import {
  moveTaskSchema,
  saveTaskSchema,
  taskIdSchema,
} from "~/schemas/clinic-task";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  getTaskBoard,
  moveTask,
  removeTask,
  saveTask,
} from "~/server/services/clinic-tasks";

const manageProcedure = clinicProcedure.use(requirePermission("tasks:manage"));

/** Who does what at the clinic, for its owner and staff. */
export const clinicTaskRouter = createTRPCRouter({
  board: manageProcedure.query(({ ctx }) => getTaskBoard(ctx)),
  save: manageProcedure
    .input(saveTaskSchema)
    .mutation(({ ctx, input }) => saveTask(ctx, input)),
  move: manageProcedure
    .input(moveTaskSchema)
    .mutation(({ ctx, input }) => moveTask(ctx, input)),
  remove: manageProcedure
    .input(taskIdSchema)
    .mutation(({ ctx, input }) => removeTask(ctx, input.taskId)),
});
