import { z } from "zod";

import { pageSchema } from "~/schemas/api";

/**
 * `version` is the `version` of the visit on the screen. If it changed in the meantime, nothing happens:
 * a doctor never accepts a time they haven't seen.
 */
export const visitSchema = z.object({
  appointmentId: z.uuid(),
  version: z.date(),
});
export type VisitInput = z.infer<typeof visitSchema>;

export const moveVisitSchema = visitSchema.extend({ startsAt: z.date() });
export type VisitMove = z.infer<typeof moveVisitSchema>;

export const declineVisitSchema = visitSchema.extend({
  reason: z.string().trim().min(1).max(500),
});
export type VisitDecline = z.infer<typeof declineVisitSchema>;

export const visitListSchema = pageSchema.extend({
  when: z.enum(["upcoming", "past"]),
});
export type VisitListInput = z.infer<typeof visitListSchema>;
