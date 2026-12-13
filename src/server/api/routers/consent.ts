import "server-only";

import {
  accessLogSchema,
  approveConsentSchema,
  consentIdSchema,
  requestAccessSchema,
} from "~/schemas/consent";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { listAccessLog, listOwnConsents } from "~/server/services/access";
import {
  approveConsent,
  rejectConsent,
  requestAccess,
  revokeConsent,
} from "~/server/services/consent";

const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("consents:manage"),
);

export const consentRouter = createTRPCRouter({
  /** Requests that wait for an answer, and who has access now. */
  list: patientProcedure.query(({ ctx }) => listOwnConsents(ctx.actor)),
  /** Who opened the patient's own file. */
  accessLog: roleProcedure(["PATIENT"])
    .use(requirePermission("access-log:view"))
    .input(accessLogSchema)
    .query(({ ctx, input }) => listAccessLog(ctx.actor, input)),
  requestAccess: roleProcedure(["DOCTOR"])
    .use(requirePermission("consents:request"))
    .input(requestAccessSchema)
    .mutation(({ ctx, input }) => requestAccess(ctx.actor, input)),
  approve: patientProcedure
    .input(approveConsentSchema)
    .mutation(({ ctx, input }) => approveConsent(ctx.actor, input)),
  reject: patientProcedure
    .input(consentIdSchema)
    .mutation(({ ctx, input }) => rejectConsent(ctx.actor, input.consentId)),
  revoke: patientProcedure
    .input(consentIdSchema)
    .mutation(({ ctx, input }) => revokeConsent(ctx.actor, input.consentId)),
});
