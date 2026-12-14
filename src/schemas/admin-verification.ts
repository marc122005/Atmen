import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import {
  VerificationStatus,
  VerificationSubject,
} from "../../generated/prisma/enums";

export const verificationsSchema = pageSchema.extend({
  status: z.enum(VerificationStatus),
  /** Undefined for both. */
  subject: z.enum(VerificationSubject).optional(),
  /** Part of a name, or of a license number. */
  search: z.string().trim().max(100).optional(),
});
export type VerificationsInput = z.infer<typeof verificationsSchema>;

export const verificationIdSchema = z.object({ requestId: z.uuid() });

export const reasonFormSchema = z.object({
  /** The person reads it. */
  reason: z.string().trim().min(5).max(500),
});

export const reviewSchema = z.discriminatedUnion("decision", [
  verificationIdSchema.extend({ decision: z.literal("APPROVED") }),
  verificationIdSchema.extend({
    decision: z.enum(["REJECTED", "REVOKED"]),
    ...reasonFormSchema.shape,
  }),
]);
export type Review = z.infer<typeof reviewSchema>;
