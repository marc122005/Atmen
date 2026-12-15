import "server-only";

import { getIP } from "better-auth/api";

import {
  invitationAnswerSchema,
  invitationIdSchema,
  memberIdSchema,
  memberInvitationSchema,
  roomAssignmentSchema,
  staffAccountSchema,
} from "~/schemas/clinic-member";
import {
  clinicProcedure,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { auth } from "~/server/auth";
import {
  answerInvitation,
  createStaffAccount,
  listOwnInvitations,
} from "~/server/services/clinic-invitations";
import {
  assignRoom,
  cancelInvitation,
  getTeam,
  inviteMember,
  removeMember,
} from "~/server/services/clinic-members";

const manageProcedure = clinicProcedure.use(
  requirePermission("members:manage"),
);

/** Who works in the clinic. Everyone there can see it, and the owner decides. */
export const clinicTeamRouter = createTRPCRouter({
  get: clinicProcedure.query(({ ctx }) => getTeam(ctx)),
  invite: manageProcedure
    .input(memberInvitationSchema)
    .mutation(({ ctx, input }) => inviteMember(ctx, input)),
  cancelInvitation: manageProcedure
    .input(invitationIdSchema)
    .mutation(({ ctx, input }) => cancelInvitation(ctx, input.invitationId)),
  assignRoom: manageProcedure
    .input(roomAssignmentSchema)
    .mutation(({ ctx, input }) =>
      assignRoom(ctx, input.memberId, input.roomId),
    ),
  remove: manageProcedure
    .input(memberIdSchema)
    .mutation(({ ctx, input }) => removeMember(ctx, input.memberId)),
  /** The invitations that a doctor hasn't answered, in their own account. */
  ownInvitations: roleProcedure(["DOCTOR"]).query(({ ctx }) =>
    listOwnInvitations(ctx.actor),
  ),
  /** Not a member yet, so the invitation says which clinic. The service checks that it is theirs. */
  answerInvitation: protectedProcedure
    .input(invitationAnswerSchema)
    .mutation(({ ctx, input }) =>
      answerInvitation(ctx.actor, input.invitation, input.accept),
    ),
  /** No account yet, so the token is all there is. */
  createStaffAccount: publicProcedure
    .input(staffAccountSchema)
    .mutation(({ ctx, input }) =>
      createStaffAccount(input, {
        ip: getIP(ctx.headers, auth.options),
        userAgent: ctx.headers.get("user-agent"),
      }),
    ),
});
