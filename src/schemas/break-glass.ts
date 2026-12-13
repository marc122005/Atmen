import { z } from "zod";

const MAX_REASON_LENGTH = 500;

/** Without a reason nobody gets in (AUDIT-08). */
export const breakGlassReasonSchema = z.object({
  reason: z.string().trim().min(1).max(MAX_REASON_LENGTH),
});

export const openCardSchema = breakGlassReasonSchema.extend({
  /** From the address in the QR code. */
  token: z.string().min(1).max(100),
});
export type OpenCardInput = z.infer<typeof openCardSchema>;

export const breakGlassAccessSchema = z.object({ accessId: z.uuid() });
