import "server-only";

import {
  clinicsSchema,
  listedClinicSchema,
  suspendClinicSchema,
} from "~/schemas/admin-clinic";
import {
  adminProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  countClinics,
  listClinics,
  reopenClinic,
  suspendClinic,
} from "~/server/services/admin-clinics";

const manageProcedure = adminProcedure.use(requirePermission("clinics:manage"));

export const adminClinicRouter = createTRPCRouter({
  count: manageProcedure.query(() => countClinics()),
  list: manageProcedure
    .input(clinicsSchema)
    .query(({ input }) => listClinics(input)),
  suspend: manageProcedure
    .input(suspendClinicSchema)
    .mutation(({ ctx, input }) => suspendClinic(ctx.actor, input)),
  reopen: manageProcedure
    .input(listedClinicSchema)
    .mutation(({ ctx, input }) => reopenClinic(ctx.actor, input.listedId)),
});
