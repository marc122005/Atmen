import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";
import { ticketSchema } from "~/schemas/file";
import {
  birthDateSchema,
  nameSchema,
  nationalIdSchema,
  phoneSchema,
} from "~/schemas/patient";

/** What people can sign up as. Staff are invited, and admins are created by an admin (AUTH-02). */
export const accountTypeSchema = z.enum(["PATIENT", "DOCTOR", "CLINIC"]);
export type AccountType = z.infer<typeof accountTypeSchema>;

/** What people can sign in as. Admins have a page of their own (AUTH-11). */
export type SignInType = AccountType | "ADMIN";

export const MIN_PASSWORD_LENGTH = 8;
/** Better Auth's own limit. */
export const MAX_PASSWORD_LENGTH = 128;

const text = (max: number) => z.string().trim().min(1).max(max);
export const emailSchema = z.string().trim().pipe(z.email());
const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH)
  .max(MAX_PASSWORD_LENGTH);

const licenseFields = {
  licenseNumber: text(50).transform(toWesternDigits),
  /** What the server gave for a license it has checked (src/server/services/file.ts). */
  licenseFile: ticketSchema,
};

export const accountFields = {
  name: nameSchema,
  email: emailSchema,
  password: newPasswordSchema,
  agreesToTerms: z.literal(true),
};

/** What has to be known about a clinic before its license can be checked. */
export const clinicDetailsSchema = z.object({
  clinicNameAr: text(150),
  clinicNameEn: text(150),
  ...licenseFields,
  areaId: z.uuid(),
  addressLine: text(300),
});
export type ClinicDetails = z.infer<typeof clinicDetailsSchema>;

/** Shared by the form and the server. Each account type has its own fields. */
export const signUpSchema = z.discriminatedUnion("accountType", [
  z.object({
    accountType: z.literal("PATIENT"),
    ...accountFields,
    nationalId: nationalIdSchema,
    phone: phoneSchema,
    dateOfBirth: birthDateSchema,
  }),
  z.object({
    accountType: z.literal("DOCTOR"),
    ...accountFields,
    specialtyId: z.uuid(),
    ...licenseFields,
  }),
  z.object({
    accountType: z.literal("CLINIC"),
    ...accountFields,
    ...clinicDetailsSchema.shape,
  }),
]);
export type SignUp = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  // Not checked for length: a wrong password must get the same answer as any other (AUTH-09).
  password: z.string().min(1),
  rememberMe: z.boolean(),
});

/** From an authenticator app. */
export const CODE_LENGTH = 6;
export const codeSchema = z.object({
  code: z
    .string()
    .transform(toWesternDigits)
    .pipe(z.string().regex(new RegExp(`^\\d{${CODE_LENGTH}}$`))),
});
/** Both steps in one form. The code is empty until two-step sign-in is set up. */
export const adminSignInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  code: z
    .string()
    .transform((code) => toWesternDigits(code).replace(/\s/g, ""))
    .pipe(z.union([z.literal(""), codeSchema.shape.code])),
});
export const backupCodeSchema = z.object({ code: text(50) });

export const passwordSchema = z.object({ password: z.string().min(1) });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z
  .object({ password: newPasswordSchema, confirmPassword: z.string() })
  .refine(({ password, confirmPassword }) => password === confirmPassword, {
    path: ["confirmPassword"],
  });
