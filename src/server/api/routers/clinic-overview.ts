import "server-only";

import { clinicBranchSchema } from "~/schemas/clinic-calendar";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import { getClinicOverview } from "~/server/services/clinic-overview";

/** The first page of the clinic, for its owner and staff. */
export const clinicOverviewRouter = createTRPCRouter({
  get: clinicProcedure
    .use(requirePermission("clinic-bookings:manage"))
    .input(clinicBranchSchema)
    .query(({ ctx, input }) => getClinicOverview(ctx, input)),
});
