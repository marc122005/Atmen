import "server-only";

import {
  declineVisitSchema,
  moveVisitSchema,
  reviewVisitSchema,
  scheduleSchema,
  visitListSchema,
  visitSchema,
  visitStepSchema,
} from "~/schemas/visit";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { listCalendarEvents } from "~/server/services/patient-calendar";
import { reviewVisit } from "~/server/services/reviews";
import {
  acceptProposal,
  acceptRequest,
  cancelVisit,
  declineRequest,
  listDoctorVisits,
  listPatientVisits,
  listRequests,
  moveUpRequest,
  proposeTime,
  rescheduleVisit,
  setVisitStep,
} from "~/server/services/visits";

const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("bookings:create"),
);
const doctorProcedure = roleProcedure(["DOCTOR"]).use(
  requirePermission("bookings:answer"),
);

/** What happens to a visit after it was booked. */
export const visitRouter = createTRPCRouter({
  list: patientProcedure
    .input(visitListSchema)
    .query(({ ctx, input }) => listPatientVisits(ctx.actor, input)),
  calendar: patientProcedure
    .input(scheduleSchema)
    .query(({ ctx, input }) => listCalendarEvents(ctx.actor, input)),
  cancel: patientProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => cancelVisit(ctx.actor, input)),
  reschedule: patientProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => rescheduleVisit(ctx.actor, input)),
  acceptProposal: patientProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => acceptProposal(ctx.actor, input)),
  review: patientProcedure
    .input(reviewVisitSchema)
    .mutation(({ ctx, input }) => reviewVisit(ctx.actor, input)),
  requests: doctorProcedure.query(({ ctx }) => listRequests(ctx.actor)),
  schedule: doctorProcedure
    .input(scheduleSchema)
    .query(({ ctx, input }) => listDoctorVisits(ctx.actor, input)),
  setStep: doctorProcedure
    .input(visitStepSchema)
    .mutation(({ ctx, input }) => setVisitStep(ctx.actor, input)),
  accept: doctorProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => acceptRequest(ctx.actor, input)),
  decline: doctorProcedure
    .input(declineVisitSchema)
    .mutation(({ ctx, input }) => declineRequest(ctx.actor, input)),
  propose: doctorProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => proposeTime(ctx.actor, input)),
  moveUp: doctorProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => moveUpRequest(ctx.actor, input)),
});
