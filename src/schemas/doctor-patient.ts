import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { scopesSchema } from "~/schemas/consent";

/** A doctor's access to a file that ends this soon stands out. */
export const ENDING_SOON_DAYS = 3;

export const PATIENT_FILTERS = ["endingSoon", "seenThisMonth"] as const;
export type PatientFilter = (typeof PATIENT_FILTERS)[number];

const searchSchema = z.string().trim().max(100).optional();

export const doctorPatientsSchema = pageSchema.extend({
  filter: z.enum(PATIENT_FILTERS).optional(),
  /** A name, an MRN or a condition. */
  search: searchSchema,
});
export type DoctorPatientsInput = z.infer<typeof doctorPatientsSchema>;

export const patientFileSchema = z.object({ patientId: z.uuid() });

/** Parts of a patient's file. If one of them isn't shared, nothing is shown. */
export const sharedRecordsSchema = pageSchema.extend({
  ...patientFileSchema.shape,
  scopes: scopesSchema,
  search: searchSchema,
});
export type SharedRecordsInput = z.infer<typeof sharedRecordsSchema>;
