import "server-only";

import { clinicDaySchema, deskBookingSchema } from "~/schemas/clinic-calendar";
import {
  declineVisitSchema,
  moveVisitSchema,
  visitSchema,
  visitStepSchema,
} from "~/schemas/visit";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import { bookAtDesk } from "~/server/services/booking";
import {
  getClinicDay,
  listClinicRequests,
} from "~/server/services/clinic-calendar";
import {
  acceptClinicRequest,
  cancelClinicVisit,
  declineClinicRequest,
  moveClinicVisit,
  proposeClinicTime,
  setClinicVisitStep,
} from "~/server/services/visits";

const manageProcedure = clinicProcedure.use(
  requirePermission("clinic-bookings:manage"),
);

/** The visits in a clinic, for its owner and staff. */
export const clinicCalendarRouter = createTRPCRouter({
  day: manageProcedure
    .input(clinicDaySchema)
    .query(({ ctx, input }) => getClinicDay(ctx, input)),
  requests: manageProcedure.query(({ ctx }) => listClinicRequests(ctx)),
  accept: manageProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => acceptClinicRequest(ctx, input)),
  propose: manageProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => proposeClinicTime(ctx, input)),
  decline: manageProcedure
    .input(declineVisitSchema)
    .mutation(({ ctx, input }) => declineClinicRequest(ctx, input)),
  book: manageProcedure
    .input(deskBookingSchema)
    .mutation(({ ctx, input }) => bookAtDesk(ctx, input)),
  move: manageProcedure
    .input(moveVisitSchema)
    .mutation(({ ctx, input }) => moveClinicVisit(ctx, input)),
  setStep: clinicProcedure
    .use(requirePermission("patients:check-in"))
    .input(visitStepSchema)
    .mutation(({ ctx, input }) => setClinicVisitStep(ctx, input)),
  cancel: manageProcedure
    .input(visitSchema)
    .mutation(({ ctx, input }) => cancelClinicVisit(ctx, input)),
});
