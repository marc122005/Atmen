import { z } from "zod";

import { emailSchema } from "~/schemas/auth";
import { birthDateSchema, nameSchema } from "~/schemas/patient";
import type { RecordScope } from "../../generated/prisma/enums";
import {
  BloodType,
  FamilyRelationship,
  ProxyAccess,
  Sex,
} from "../../generated/prisma/enums";

/**
 * What can be shared with a relative. Not mental health, and no record marked as private, whatever the
 * patient chooses: see `openFamilyFile`.
 */
export const FAMILY_SCOPES = [
  "VISITS",
  "DIAGNOSES",
  "LABS",
  "IMAGING",
  "PRESCRIPTIONS",
  "MEDICATIONS",
  "ALLERGIES",
] as const satisfies RecordScope[];

/** What the relative is to the person filling in the form. */
const relationshipSchema = z.enum(FamilyRelationship);

/** Someone without an account, such as a child. */
export const dependentSchema = z.object({
  name: nameSchema,
  dateOfBirth: birthDateSchema,
  sex: z.enum(Sex),
  relationship: relationshipSchema,
  bloodType: z.enum(BloodType).nullable(),
});
export type NewDependent = z.infer<typeof dependentSchema>;

export const familyInvitationSchema = z.object({
  email: emailSchema,
  relationship: relationshipSchema,
});
export type FamilyInvitation = z.infer<typeof familyInvitationSchema>;

export const invitationAnswerSchema = z.object({
  linkId: z.uuid(),
  accept: z.boolean(),
});
export type InvitationAnswer = z.infer<typeof invitationAnswerSchema>;

export const familyMemberSchema = z.object({ patientId: z.uuid() });

/** What the relative may do with the file of the person who is asking. */
export const familyAccessSchema = familyMemberSchema.extend({
  access: z.enum(ProxyAccess),
  scopes: z
    .array(z.enum(FAMILY_SCOPES))
    .transform((scopes) => [...new Set(scopes)]),
});
export type FamilyAccess = z.infer<typeof familyAccessSchema>;

export const familyHistorySchema = z.object({
  relationship: relationshipSchema,
  conditionName: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(500),
});
export type NewFamilyHistory = z.infer<typeof familyHistorySchema>;

export const familyHistoryIdSchema = z.object({ entryId: z.uuid() });
