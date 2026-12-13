import { z } from "zod";

import { nameSchema, phoneSchema } from "~/schemas/patient";
import { BloodType, ResuscitationStatus } from "../../generated/prisma/enums";

export const MAX_CONTACTS = 5;
const MAX_CONDITIONS_LENGTH = 500;

/** What the patient fills in. Allergies and medicines come from their records (database-design.md). */
export const emergencyCardSchema = z.object({
  bloodType: z.enum(BloodType).nullable(),
  resuscitationStatus: z.enum(ResuscitationStatus),
  /** Null: not answered. */
  organDonor: z.boolean().nullable(),
  conditions: z.string().trim().max(MAX_CONDITIONS_LENGTH),
  /** In the order to call them. */
  contacts: z
    .array(
      z.object({
        name: nameSchema,
        relationship: z.string().trim().min(1).max(50),
        phone: phoneSchema,
      }),
    )
    .max(MAX_CONTACTS),
});
export type EmergencyCardInput = z.input<typeof emergencyCardSchema>;
export type EmergencyCardUpdate = z.infer<typeof emergencyCardSchema>;
