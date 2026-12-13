import "server-only";

import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import {
  markReadSchema,
  notificationPreferenceSchema,
} from "~/schemas/notification";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  getNotificationPreferences,
  setNotificationPreference,
} from "~/server/services/notification-preferences";
import {
  countUnread,
  listNotifications,
  markRead,
} from "~/server/services/notifications";

export const notificationRouter = createTRPCRouter({
  unread: protectedProcedure.query(({ ctx }) => countUnread(ctx.userId)),
  list: protectedProcedure
    .input(pageSchema)
    .query(({ ctx, input }) => listNotifications(ctx.userId, input)),
  markRead: protectedProcedure
    .input(markReadSchema)
    .mutation(({ ctx, input }) => markRead(ctx.userId, input)),
  preferences: protectedProcedure
    .input(z.void())
    .query(({ ctx }) => getNotificationPreferences(ctx.userId)),
  setPreference: protectedProcedure
    .input(notificationPreferenceSchema)
    .mutation(({ ctx, input }) => setNotificationPreference(ctx.userId, input)),
});
