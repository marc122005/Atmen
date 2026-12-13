import "server-only";

import {
  doctorPatientsSchema,
  patientFileSchema,
  sharedRecordsSchema,
} from "~/schemas/doctor-patient";
import { writeRecordSchema } from "~/schemas/doctor-record";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  listDoctorPatients,
  listPeopleToAsk,
  listSharedFamilyHistory,
  listSharedRecords,
  openPatientFile,
} from "~/server/services/doctor-patients";
import { writeRecord } from "~/server/services/doctor-records";

const doctorProcedure = roleProcedure(["DOCTOR"]);
const readProcedure = doctorProcedure.use(requirePermission("records:view"));

/** What patients share with the doctor. Every read is checked and in the audit log (AUTHZ-03). */
export const doctorPatientRouter = createTRPCRouter({
  list: readProcedure
    .input(doctorPatientsSchema)
    .query(({ ctx, input }) => listDoctorPatients(ctx.actor, input)),
  toAsk: doctorProcedure
    .use(requirePermission("consents:request"))
    .query(({ ctx }) => listPeopleToAsk(ctx.actor)),
  open: readProcedure
    .input(patientFileSchema)
    .query(({ ctx, input }) => openPatientFile(ctx.actor, input.patientId)),
  records: readProcedure
    .input(sharedRecordsSchema)
    .query(({ ctx, input }) => listSharedRecords(ctx.actor, input)),
  /** A prescription, a diagnosis or a note. */
  write: doctorProcedure
    .use(requirePermission("records:create"))
    .input(writeRecordSchema)
    .mutation(({ ctx, input }) => writeRecord(ctx.actor, input)),
  familyHistory: readProcedure
    .input(patientFileSchema)
    .query(({ ctx, input }) =>
      listSharedFamilyHistory(ctx.actor, input.patientId),
    ),
});
