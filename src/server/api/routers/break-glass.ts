import "server-only";

import { breakGlassAccessSchema, openCardSchema } from "~/schemas/break-glass";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { openCard, viewCard } from "~/server/services/break-glass";

/** Approved doctors only (decision 12). */
const doctorProcedure = roleProcedure(["DOCTOR"]).use(
  requirePermission("break-glass:open"),
);

export const breakGlassRouter = createTRPCRouter({
  open: doctorProcedure
    .input(openCardSchema)
    .mutation(({ ctx, input }) => openCard(ctx.actor, input)),
  /** Each time is written in the audit log. */
  view: doctorProcedure
    .input(breakGlassAccessSchema)
    .query(({ ctx, input }) => viewCard(ctx.actor, input.accessId)),
});
