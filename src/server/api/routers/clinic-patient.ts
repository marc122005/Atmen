import "server-only";

import {
  clinicPatientIdSchema,
  clinicPatientSchema,
  clinicPatientsSchema,
  linkAnswerSchema,
  updateClinicPatientSchema,
} from "~/schemas/clinic-patient";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  answerLinkRequest,
  listLinkRequests,
  requestLink,
} from "~/server/services/clinic-links";
import {
  countClinicPatients,
  getClinicPatient,
  listClinicPatients,
  registerClinicPatient,
  updateClinicPatient,
} from "~/server/services/clinic-patients";

const manageProcedure = clinicProcedure.use(
  requirePermission("clinic-patients:manage"),
);
const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("consents:manage"),
);

/** Who the clinic has registered, for its owner and staff. */
export const clinicPatientRouter = createTRPCRouter({
  count: manageProcedure.query(({ ctx }) => countClinicPatients(ctx)),
  list: manageProcedure
    .input(clinicPatientsSchema)
    .query(({ ctx, input }) => listClinicPatients(ctx, input)),
  get: manageProcedure
    .input(clinicPatientIdSchema)
    .query(({ ctx, input }) => getClinicPatient(ctx, input.clinicPatientId)),
  register: manageProcedure
    .input(clinicPatientSchema)
    .mutation(({ ctx, input }) => registerClinicPatient(ctx, input)),
  update: manageProcedure
    .input(updateClinicPatientSchema)
    .mutation(({ ctx, input: { clinicPatientId, ...details } }) =>
      updateClinicPatient(ctx, clinicPatientId, details),
    ),
  requestLink: manageProcedure
    .input(clinicPatientIdSchema)
    .mutation(({ ctx, input }) => requestLink(ctx, input.clinicPatientId)),
});

/** The patient's side: which clinics want to link, and the answer. */
export const clinicLinkRouter = createTRPCRouter({
  requests: patientProcedure.query(({ ctx }) => listLinkRequests(ctx.actor)),
  answer: patientProcedure
    .input(linkAnswerSchema)
    .mutation(({ ctx, input }) =>
      answerLinkRequest(ctx.actor, input.clinicPatientId, input.accept),
    ),
});
