import { z } from "zod";

import { accountFields, emailSchema } from "~/schemas/auth";
import { localeSchema } from "~/schemas/locale";

/** Only the person who registers a clinic is its owner, so nobody is invited as one. */
export const INVITED_ROLES = ["DOCTOR", "STAFF"] as const;
export type InvitedRole = (typeof INVITED_ROLES)[number];

export const memberInvitationSchema = z.object({
  email: emailSchema.transform((email) => email.toLowerCase()),
  memberRole: z.enum(INVITED_ROLES),
});
export type MemberInvitation = z.infer<typeof memberInvitationSchema>;

export const memberIdSchema = z.object({ memberId: z.uuid() });
export const invitationIdSchema = z.object({ invitationId: z.uuid() });
export const roomAssignmentSchema = memberIdSchema.extend({
  roomId: z.uuid().nullable(),
});

/** From the link in the email. */
export const invitationTokenSchema = z.object({
  token: z.string().min(1).max(100),
});

/** A doctor answers from their own account with the id, or with the token in the email. */
export const invitationAnswerSchema = z.object({
  invitation: z.union([invitationTokenSchema, invitationIdSchema]),
  accept: z.boolean(),
});
export type InvitationKey = z.infer<
  typeof invitationAnswerSchema
>["invitation"];

/** Staff can't sign up by themselves (AUTH-02). Their email is the one that was invited. */
export const staffAccountFormSchema = z.object({
  name: accountFields.name,
  password: accountFields.password,
  agreesToTerms: accountFields.agreesToTerms,
});
export const staffAccountSchema = staffAccountFormSchema.extend({
  ...invitationTokenSchema.shape,
  locale: localeSchema,
});
export type StaffAccount = z.infer<typeof staffAccountSchema>;
