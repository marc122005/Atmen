import "server-only";

import { printPrescriptionSchema } from "~/schemas/doctor-record";
import { localeSchema } from "~/schemas/locale";
import {
  addRecordSchema,
  correctionAnswerSchema,
  correctionRequestSchema,
  correctionSchema,
  filePatientSchema,
  recordIdSchema,
  recordListSchema,
} from "~/schemas/medical-record";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  addRecord,
  getRecord,
  listRecords,
} from "~/server/services/medical-record";
import {
  answerCorrection,
  correctRecord,
  requestCorrection,
} from "~/server/services/record-correction";
import { printPrescription } from "~/server/services/doctor-records";
import { exportRecords } from "~/server/services/record-export";

const patientProcedure = roleProcedure(["PATIENT"]);

export const medicalRecordRouter = createTRPCRouter({
  list: patientProcedure
    .use(requirePermission("records:view"))
    .input(recordListSchema)
    .query(({ ctx, input }) => listRecords(ctx.actor, input)),
  /** Each time is written in the audit log. */
  get: roleProcedure(["PATIENT", "DOCTOR"])
    .use(requirePermission("records:view"))
    .input(recordIdSchema)
    .query(({ ctx, input }) => getRecord(ctx.actor, input.recordId)),
  add: patientProcedure
    .use(requirePermission("records:upload"))
    .input(addRecordSchema)
    .mutation(({ ctx, input }) => addRecord(ctx.actor, input)),
  /** Saves a new version of something the patient or their family added. */
  correct: patientProcedure
    .use(requirePermission("records:correct"))
    .input(correctionSchema)
    .mutation(({ ctx, input }) => correctRecord(ctx.actor, input)),
  requestCorrection: patientProcedure
    .use(requirePermission("records:correct"))
    .input(correctionRequestSchema)
    .mutation(({ ctx, input }) => requestCorrection(ctx.actor, input)),
  /** For the doctor who wrote the record. */
  answerCorrection: roleProcedure(["DOCTOR"])
    .use(requirePermission("records:correct"))
    .input(correctionAnswerSchema)
    .mutation(({ ctx, input }) => answerCorrection(ctx.actor, input)),
  /** A mutation, because each time is written in the audit log. */
  printPrescription: roleProcedure(["PATIENT", "DOCTOR"])
    .use(requirePermission("records:view"))
    .input(printPrescriptionSchema)
    .mutation(({ ctx, input }) => printPrescription(ctx.actor, input)),
  /** A mutation, because each export is written in the audit log. */
  export: patientProcedure
    .use(requirePermission("records:export"))
    .input(filePatientSchema.extend({ locale: localeSchema }))
    .mutation(({ ctx, input }) => exportRecords(ctx.actor, input)),
});
