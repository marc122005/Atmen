import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { birthDateSchema, nameSchema, phoneSchema } from "~/schemas/patient";
import { Sex } from "../../generated/prisma/enums";

const noteSchema = z.string().trim().max(500);

/** What the clinic writes down itself about someone (AUTHZ-07). Not their medical file. */
export const clinicPatientSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  dateOfBirth: birthDateSchema,
  sex: z.enum(Sex),
  allergies: noteSchema,
  chronicConditions: noteSchema,
});
export type ClinicPatientDetails = z.infer<typeof clinicPatientSchema>;

export const clinicPatientIdSchema = z.object({ clinicPatientId: z.uuid() });
export const updateClinicPatientSchema = clinicPatientSchema.extend(
  clinicPatientIdSchema.shape,
);

export const clinicPatientsSchema = pageSchema.extend({
  /** Part of a name, or a whole phone number. */
  search: z.string().trim().max(100).optional(),
});
export type ClinicPatientsInput = z.infer<typeof clinicPatientsSchema>;

/** The patient's answer to a clinic. */
export const linkAnswerSchema = clinicPatientIdSchema.extend({
  accept: z.boolean(),
});
