import "server-only";

import { bookingSchema } from "~/schemas/booking";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { book, listBookingPeople } from "~/server/services/booking";

const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("bookings:create"),
);

export const bookingRouter = createTRPCRouter({
  people: patientProcedure.query(({ ctx }) => listBookingPeople(ctx.actor)),
  book: patientProcedure
    .input(bookingSchema)
    .mutation(({ ctx, input }) => book(ctx.actor, input)),
});
