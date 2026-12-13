import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { RecordScope } from "../../generated/prisma/enums";

/** Access always ends, at the latest after a year. */
export const MAX_CONSENT_DAYS = 365;
/** What a patient can choose from, as in the approved design: 24 hours, 48 hours, 7 days, 30 days. */
export const CONSENT_DURATIONS = [1, 2, 7, 30] as const;
export type ConsentDuration = (typeof CONSENT_DURATIONS)[number];
const MAX_PURPOSE_LENGTH = 500;

export const scopesSchema = z
  .array(z.enum(RecordScope))
  .min(1)
  .transform((scopes) => [...new Set(scopes)]);
const durationSchema = z.int().min(1).max(MAX_CONSENT_DAYS);

/** A doctor asking a patient to see parts of their file. */
export const requestAccessSchema = z.object({
  patientId: z.uuid(),
  scopes: scopesSchema,
  purpose: z.string().trim().min(1).max(MAX_PURPOSE_LENGTH),
  durationDays: durationSchema,
});
export type AccessRequest = z.infer<typeof requestAccessSchema>;

/** The patient decides what is shared and for how long, whatever was asked for. */
export const approveConsentSchema = z.object({
  consentId: z.uuid(),
  scopes: scopesSchema,
  durationDays: z.literal(CONSENT_DURATIONS),
});
export type ConsentApproval = z.infer<typeof approveConsentSchema>;

/** The audit log has no single id to continue from, so a page starts after a time. */
export const accessLogSchema = pageSchema.extend({
  cursor: z.date().nullish(),
});
export type AccessLogInput = z.infer<typeof accessLogSchema>;

export const consentIdSchema = z.object({ consentId: z.uuid() });
