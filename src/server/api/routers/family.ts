import "server-only";

import {
  dependentSchema,
  familyAccessSchema,
  familyHistoryIdSchema,
  familyHistorySchema,
  familyInvitationSchema,
  familyMemberSchema,
  invitationAnswerSchema,
} from "~/schemas/family";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { getFamilyCard } from "~/server/services/emergency-card";
import {
  addDependent,
  addFamilyHistory,
  answerInvitation,
  getFamily,
  inviteRelative,
  removeFamilyHistory,
  removeRelative,
  setFamilyAccess,
} from "~/server/services/family";

const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("family:manage"),
);

export const familyRouter = createTRPCRouter({
  get: patientProcedure.query(({ ctx }) => getFamily(ctx.actor)),
  addDependent: patientProcedure
    .input(dependentSchema)
    .mutation(({ ctx, input }) => addDependent(ctx.actor, input)),
  invite: patientProcedure
    .input(familyInvitationSchema)
    .mutation(({ ctx, input }) => inviteRelative(ctx.actor, input)),
  answerInvitation: patientProcedure
    .input(invitationAnswerSchema)
    .mutation(({ ctx, input }) => answerInvitation(ctx.actor, input)),
  setAccess: patientProcedure
    .input(familyAccessSchema)
    .mutation(({ ctx, input }) => setFamilyAccess(ctx.actor, input)),
  remove: patientProcedure
    .input(familyMemberSchema)
    .mutation(({ ctx, input }) => removeRelative(ctx.actor, input.patientId)),
  addHistory: patientProcedure
    .input(familyHistorySchema)
    .mutation(({ ctx, input }) => addFamilyHistory(ctx.actor, input)),
  removeHistory: patientProcedure
    .input(familyHistoryIdSchema)
    .mutation(({ ctx, input }) =>
      removeFamilyHistory(ctx.actor, input.entryId),
    ),
  /** A relative's emergency card. Each time is written in the audit log. */
  emergencyCard: patientProcedure
    .input(familyMemberSchema)
    .query(({ ctx, input }) => getFamilyCard(ctx.actor, input.patientId)),
});
