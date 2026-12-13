import { z } from "zod";

import { localeSchema } from "~/schemas/locale";
import { recordIdSchema } from "~/schemas/medical-record";
import { DiagnosisStatus } from "../../generated/prisma/enums";

/** What a doctor writes in the file of a patient who shares that part of it. */

export const MAX_PRESCRIPTION_ITEMS = 20;
const MAX_DAYS = 365;

const shortText = z.string().trim().max(200);
const longText = z.string().trim().max(5000);

/**
 * Part of the patient's mental health: saved under that scope with encrypted details, and never shared
 * with family (PRIV-02).
 */
const isMentalHealth = z.boolean();

export const doctorDiagnosisSchema = z.object({
  type: z.literal("DIAGNOSIS"),
  title: shortText.min(1),
  clinicalStatus: z.enum(DiagnosisStatus),
  details: longText,
  isMentalHealth,
});

export const prescriptionItemSchema = z.object({
  drugName: shortText.min(1),
  strength: shortText,
  dose: shortText.min(1),
  frequency: shortText.min(1),
  /** Empty for a medicine without an end. */
  durationDays: z.int().min(1).max(MAX_DAYS).nullable(),
  instructions: shortText,
});

export const doctorPrescriptionSchema = z.object({
  type: z.literal("PRESCRIPTION"),
  items: z.array(prescriptionItemSchema).min(1).max(MAX_PRESCRIPTION_ITEMS),
  notes: longText,
});

export const doctorNoteSchema = z.object({
  type: z.literal("VISIT_NOTE"),
  title: shortText.min(1),
  /** The patient reads this. */
  details: longText.min(1),
  /** Only the doctor who wrote it reads this. */
  privateNote: longText,
  isMentalHealth,
});

export const doctorRecordSchema = z.discriminatedUnion("type", [
  doctorDiagnosisSchema,
  doctorPrescriptionSchema,
  doctorNoteSchema,
]);
export type DoctorRecord = z.infer<typeof doctorRecordSchema>;

export const writeRecordSchema = z.object({
  patientId: z.uuid(),
  record: doctorRecordSchema,
});
export type WriteRecord = z.infer<typeof writeRecordSchema>;

export const printPrescriptionSchema = recordIdSchema.extend({
  locale: localeSchema,
});
export type PrintPrescription = z.infer<typeof printPrescriptionSchema>;
