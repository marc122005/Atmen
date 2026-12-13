import "server-only";

import {
  newRecordSchema,
  recordIdSchema,
  recordListSchema,
} from "~/schemas/medical-record";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  addOwnRecord,
  getRecord,
  listOwnRecords,
} from "~/server/services/medical-record";

const patientProcedure = roleProcedure(["PATIENT"]);

export const medicalRecordRouter = createTRPCRouter({
  list: patientProcedure
    .use(requirePermission("records:view"))
    .input(recordListSchema)
    .query(({ ctx, input }) => listOwnRecords(ctx.actor, input)),
  /** Each time is written in the audit log. */
  get: patientProcedure
    .use(requirePermission("records:view"))
    .input(recordIdSchema)
    .query(({ ctx, input }) => getRecord(ctx.actor, input.recordId)),
  add: patientProcedure
    .use(requirePermission("records:upload"))
    .input(newRecordSchema)
    .mutation(({ ctx, input }) => addOwnRecord(ctx.actor, input)),
});
