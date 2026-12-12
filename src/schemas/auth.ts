import { z } from "zod";

/** What people can sign up as. Staff are invited, and admins are created by an admin (AUTH-02). */
export const accountTypeSchema = z.enum(["PATIENT", "DOCTOR", "CLINIC"]);
export type AccountType = z.infer<typeof accountTypeSchema>;

export const MIN_PASSWORD_LENGTH = 8;
