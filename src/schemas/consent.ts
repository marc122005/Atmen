import { z } from "zod";

import { RecordScope } from "../../generated/prisma/enums";

/** Access always ends, at the latest after a year. */
export const MAX_CONSENT_DAYS = 365;
const MAX_PURPOSE_LENGTH = 500;

const scopesSchema = z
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
  durationDays: durationSchema,
});
export type ConsentApproval = z.infer<typeof approveConsentSchema>;

export const consentIdSchema = z.object({ consentId: z.uuid() });
