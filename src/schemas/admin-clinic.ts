import { z } from "zod";

import { reasonFormSchema } from "~/schemas/admin-verification";
import { pageSchema } from "~/schemas/api";
import { VerificationStatus } from "../../generated/prisma/enums";

export const clinicsSchema = pageSchema.extend({
  status: z.enum(VerificationStatus).optional(),
  /** Part of a name or license number. */
  search: z.string().trim().max(200).optional(),
});
export type ClinicsInput = z.infer<typeof clinicsSchema>;

/** Not `clinicId`, which is always the clinic of the person asking (AUTHZ-05). */
export const listedClinicSchema = z.object({ listedId: z.uuid() });

export const suspendClinicSchema = listedClinicSchema.extend(
  reasonFormSchema.shape,
);
export type ClinicSuspension = z.infer<typeof suspendClinicSchema>;
