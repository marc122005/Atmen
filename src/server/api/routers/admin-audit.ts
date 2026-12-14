import "server-only";

import {
  auditLogSchema,
  incidentsSchema,
  reviewIncidentSchema,
} from "~/schemas/admin-audit";
import {
  adminProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  countOpenIncidents,
  listAuditLog,
  listIncidents,
  reviewIncident,
} from "~/server/services/admin-audit";

const reviewProcedure = adminProcedure.use(requirePermission("audit:review"));

/** The log can only be read: the database refuses changes to it (AUDIT-03). */
export const adminAuditRouter = createTRPCRouter({
  list: reviewProcedure
    .input(auditLogSchema)
    .query(({ input }) => listAuditLog(input)),
  countIncidents: reviewProcedure.query(() => countOpenIncidents()),
  incidents: reviewProcedure
    .input(incidentsSchema)
    .query(({ input }) => listIncidents(input)),
  reviewIncident: reviewProcedure
    .input(reviewIncidentSchema)
    .mutation(({ ctx, input }) => reviewIncident(ctx.actor, input)),
});
