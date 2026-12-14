import "server-only";

import {
  accountIdSchema,
  changeRoleSchema,
  createAdminSchema,
  usersSchema,
} from "~/schemas/admin-user";
import {
  adminProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  changeRole,
  countUsers,
  createAdmin,
  endSessions,
  getUserSummary,
  listUsers,
  reactivateAccount,
  suspendAccount,
} from "~/server/services/admin-users";

const manageProcedure = adminProcedure.use(requirePermission("users:manage"));

/** Everyone's accounts. Nothing here shows a medical file. */
export const adminUserRouter = createTRPCRouter({
  count: manageProcedure.query(() => countUsers()),
  list: manageProcedure
    .input(usersSchema)
    .query(({ input }) => listUsers(input)),
  get: manageProcedure
    .input(accountIdSchema)
    .query(({ ctx, input }) => getUserSummary(ctx.actor, input.accountId)),
  suspend: manageProcedure
    .input(accountIdSchema)
    .mutation(({ ctx, input }) => suspendAccount(ctx.actor, input.accountId)),
  reactivate: manageProcedure
    .input(accountIdSchema)
    .mutation(({ ctx, input }) =>
      reactivateAccount(ctx.actor, input.accountId),
    ),
  changeRole: manageProcedure
    .input(changeRoleSchema)
    .mutation(({ ctx, input }) => changeRole(ctx.actor, input)),
  endSessions: manageProcedure
    .input(accountIdSchema)
    .mutation(({ ctx, input }) => endSessions(ctx.actor, input.accountId)),
  createAdmin: manageProcedure
    .input(createAdminSchema)
    .mutation(({ ctx, input }) => createAdmin(ctx.actor, input)),
});
