import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { emailSchema } from "~/schemas/auth";
import { nameSchema } from "~/schemas/patient";
import { AccountStatus, UserRole } from "../../generated/prisma/enums";

export const ROLE_GROUPS = [
  "ALL",
  "PATIENTS",
  "DOCTORS",
  "CLINICS",
  "ADMINS",
] as const;

export const usersSchema = pageSchema.extend({
  group: z.enum(ROLE_GROUPS),
  status: z.enum(AccountStatus).optional(),
  /** Part of a name, or a whole email, phone number or account id. */
  search: z.string().trim().max(200).optional(),
});
export type UsersInput = z.infer<typeof usersSchema>;

/** "account" and not "user", because `userId` is always the person asking (AUTHZ-05). */
export const accountIdSchema = z.object({ accountId: z.uuid() });

export const changeRoleSchema = accountIdSchema.extend({
  newRole: z.enum(UserRole),
});
export type RoleChange = z.infer<typeof changeRoleSchema>;

export const createAdminSchema = z.object({
  name: nameSchema,
  email: emailSchema,
});
export type NewAdmin = z.infer<typeof createAdminSchema>;
