import "server-only";

import { z } from "zod";

import { notificationPreferenceSchema } from "~/schemas/notification";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  getNotificationPreferences,
  setNotificationPreference,
} from "~/server/services/notification-preferences";

export const notificationRouter = createTRPCRouter({
  preferences: protectedProcedure
    .input(z.void())
    .query(({ ctx }) => getNotificationPreferences(ctx.userId)),
  setPreference: protectedProcedure
    .input(notificationPreferenceSchema)
    .mutation(({ ctx, input }) => setNotificationPreference(ctx.userId, input)),
});
