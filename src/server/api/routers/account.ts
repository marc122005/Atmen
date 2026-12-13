import "server-only";

import { z } from "zod";

import { sessionIdSchema } from "~/schemas/account";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  getSecurity,
  signOutDevice,
  signOutOtherDevices,
} from "~/server/services/account-settings";

/** Someone's own account, whatever their role. */
export const accountRouter = createTRPCRouter({
  security: protectedProcedure
    .input(z.void())
    .query(({ ctx }) => getSecurity(ctx.userId, ctx.session.session.id)),
  signOutDevice: protectedProcedure
    .input(sessionIdSchema)
    .mutation(({ ctx, input }) => signOutDevice(ctx.userId, input.sessionId)),
  signOutOtherDevices: protectedProcedure
    .input(z.void())
    .mutation(({ ctx }) =>
      signOutOtherDevices(ctx.userId, ctx.session.session.id),
    ),
});
