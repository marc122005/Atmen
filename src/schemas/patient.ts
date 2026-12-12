import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";

/** Spaces and dashes are how people write numbers, not part of them. */
const cleanNumber = (value: string) =>
  toWesternDigits(value).replace(/[\s-]/g, "");

export const nationalIdSchema = z
  .string()
  .transform(cleanNumber)
  .pipe(z.string().regex(/^\d{14}$/));

/**
 * An Egyptian mobile number, however it is typed, as "+201002219044". One form for each number:
 * otherwise "0100…" and "+20100…" would count as two different phones.
 */
export const phoneSchema = z
  .string()
  .transform(cleanNumber)
  .pipe(z.string().regex(/^(\+20|0020|20|0)?1[0125]\d{8}$/))
  .transform((value) => `+20${value.slice(-10)}`);

export const patientIdentitySchema = z.object({
  nationalId: nationalIdSchema.optional(),
  phone: phoneSchema.optional(),
});
export type PatientIdentity = z.infer<typeof patientIdentitySchema>;
