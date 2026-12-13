import "server-only";

import { z } from "zod";

import { localeSchema } from "~/schemas/locale";
import {
  correctionAnswerSchema,
  correctionRequestSchema,
  correctionSchema,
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
import {
  answerCorrection,
  correctOwnRecord,
  requestCorrection,
} from "~/server/services/record-correction";
import { exportOwnRecords } from "~/server/services/record-export";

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
  /** Saves a new version of something the patient added. */
  correct: patientProcedure
    .use(requirePermission("records:correct"))
    .input(correctionSchema)
    .mutation(({ ctx, input }) => correctOwnRecord(ctx.actor, input)),
  requestCorrection: patientProcedure
    .use(requirePermission("records:correct"))
    .input(correctionRequestSchema)
    .mutation(({ ctx, input }) => requestCorrection(ctx.actor, input)),
  /** For the doctor who wrote the record. */
  answerCorrection: roleProcedure(["DOCTOR"])
    .use(requirePermission("records:correct"))
    .input(correctionAnswerSchema)
    .mutation(({ ctx, input }) => answerCorrection(ctx.actor, input)),
  /** A mutation, because each export is written in the audit log. */
  export: patientProcedure
    .use(requirePermission("records:export"))
    .input(z.object({ locale: localeSchema }))
    .mutation(({ ctx, input }) => exportOwnRecords(ctx.actor, input.locale)),
});
