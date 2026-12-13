import "server-only";

import {
  declineVisitSchema,
  moveVisitSchema,
  visitListSchema,
  visitSchema,
} from "~/schemas/visit";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  acceptProposal,
  acceptRequest,
  cancelVisit,
  declineRequest,
  listPatientVisits,
  listRequests,
  moveUpRequest,
  proposeTime,
  rescheduleVisit,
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
  cancel: patientProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => cancelVisit(ctx.actor, input)),
  reschedule: patientProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => rescheduleVisit(ctx.actor, input)),
  acceptProposal: patientProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => acceptProposal(ctx.actor, input)),
  requests: doctorProcedure.query(({ ctx }) => listRequests(ctx.actor)),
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
