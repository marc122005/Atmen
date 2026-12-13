import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";
import { toCairo } from "~/lib/time";
import { Governorate, Sex } from "../../generated/prisma/enums";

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

const OLDEST_DATE = "1900-01-01";
/** A day that has already started in Egypt. */
export const pastDateSchema = z.iso
  .date()
  .refine((date) => date >= OLDEST_DATE && date <= toCairo(new Date()).date);
export const birthDateSchema = pastDateSchema;

export const nameSchema = z.string().trim().min(1).max(100);

export const patientIdentitySchema = z.object({
  nationalId: nationalIdSchema.optional(),
  phone: phoneSchema.optional(),
});
export type PatientIdentity = z.infer<typeof patientIdentitySchema>;

/** What patients can change about themselves. Their email is part of signing in, so it is not here. */
export const updateProfileSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  dateOfBirth: birthDateSchema,
  sex: z.enum(Sex),
  governorate: z.enum(Governorate).nullable(),
  /** Only when it changes: the form never gets the saved one, just the start of it. */
  nationalId: z.literal("").or(nationalIdSchema),
  /** A new picture that was just uploaded. */
  avatarFileId: z.literal("").or(z.uuid()),
});
export type ProfileUpdate = z.infer<typeof updateProfileSchema>;
