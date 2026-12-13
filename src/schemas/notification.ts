import { z } from "zod";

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
