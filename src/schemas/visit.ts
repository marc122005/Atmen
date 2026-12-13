import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import type { AppointmentStatus } from "../../generated/prisma/enums";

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

export const RATINGS = [1, 2, 3, 4, 5] as const;
/** No `version`: a visit that is over doesn't change. */
export const reviewVisitSchema = z.object({
  appointmentId: z.uuid(),
  rating: z.int().min(1).max(5),
  comment: z.string().trim().max(500),
});
export type VisitReview = z.infer<typeof reviewVisitSchema>;

/** What a doctor can say about a visit from the day it is on. */
export const VISIT_STEPS = [
  "CHECKED_IN",
  "IN_PROGRESS",
  "COMPLETED",
  "NO_SHOW",
] as const satisfies AppointmentStatus[];
export type VisitStep = (typeof VISIT_STEPS)[number];

/** What can come after what. Someone who was missed can still arrive late. */
export const NEXT_STEPS: Record<AppointmentStatus, VisitStep[]> = {
  REQUESTED: [],
  CONFIRMED: ["CHECKED_IN", "IN_PROGRESS", "NO_SHOW"],
  CHECKED_IN: ["IN_PROGRESS", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  DECLINED: [],
  NO_SHOW: ["CHECKED_IN"],
};

export const visitStepSchema = visitSchema.extend({
  status: z.enum(VISIT_STEPS),
});
export type VisitStepInput = z.infer<typeof visitStepSchema>;

/** A month on a calendar with full weeks. */
const MAX_SCHEDULE_DAYS = 42;
/** `from` is a date in Cairo. */
export const scheduleSchema = z.object({
  from: z.iso.date(),
  days: z.int().min(1).max(MAX_SCHEDULE_DAYS),
});
export type ScheduleInput = z.infer<typeof scheduleSchema>;

export const visitListSchema = pageSchema.extend({
  when: z.enum(["upcoming", "past"]),
});
export type VisitListInput = z.infer<typeof visitListSchema>;
