import "server-only";

import { clinicDaySchema, deskBookingSchema } from "~/schemas/clinic-calendar";
import { moveVisitSchema, visitSchema, visitStepSchema } from "~/schemas/visit";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import { bookAtDesk } from "~/server/services/booking";
import { getClinicDay } from "~/server/services/clinic-calendar";
import {
  cancelClinicVisit,
  moveClinicVisit,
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
