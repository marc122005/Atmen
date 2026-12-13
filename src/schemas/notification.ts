import { z } from "zod";

/** Without an id: all of them. */
export const markReadSchema = z.object({ notificationId: z.uuid().optional() });
export type MarkRead = z.infer<typeof markReadSchema>;

/** What people can turn off. Never SECURITY or BREAK_GLASS (JOB-06). */
export const OPTIONAL_NOTIFICATIONS = [
  "APPOINTMENT",
  "CONSENT",
  "PAYMENT",
  "AI",
  "SYSTEM",
] as const;
export type OptionalNotification = (typeof OPTIONAL_NOTIFICATIONS)[number];

export const notificationPreferenceSchema = z.object({
  type: z.enum(OPTIONAL_NOTIFICATIONS),
  enabled: z.boolean(),
});
export type NotificationPreference = z.infer<
  typeof notificationPreferenceSchema
>;
