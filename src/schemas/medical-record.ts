import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { pastDateSchema } from "~/schemas/patient";
import {
  AllergyCategory,
  AllergySeverity,
  DiagnosisStatus,
  ImagingModality,
  type RecordScope,
  RecordType,
} from "../../generated/prisma/enums";

export const MAX_RECORD_FILES = 5;

const shortText = z.string().trim().max(200);

const common = {
  title: shortText.min(1),
  /** The day it happened, on the calendar in Egypt. */
  date: pastDateSchema,
  details: z.string().trim().max(5000),
  /** Files the patient just uploaded. */
  fileIds: z
    .array(z.uuid())
    .max(MAX_RECORD_FILES)
    .refine((ids) => new Set(ids).size === ids.length),
};

/** What patients can add to their own file. `title` is the medicine, allergy or test itself. */
export const newRecordSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("LAB_REPORT"), ...common, labName: shortText }),
  z.object({
    type: z.literal("IMAGING"),
    ...common,
    modality: z.enum(ImagingModality),
  }),
  z.object({
    type: z.literal("DIAGNOSIS"),
    ...common,
    clinicalStatus: z.enum(DiagnosisStatus),
  }),
  z.object({ type: z.literal("PRESCRIPTION"), ...common }),
  z.object({
    type: z.literal("MEDICATION"),
    ...common,
    dose: shortText,
    frequency: shortText,
    isActive: z.boolean(),
  }),
  z.object({
    type: z.literal("ALLERGY"),
    ...common,
    category: z.enum(AllergyCategory),
    severity: z.enum(AllergySeverity),
    reaction: shortText,
  }),
  z.object({ type: z.literal("VISIT_NOTE"), ...common }),
]);
export type NewRecord = z.infer<typeof newRecordSchema>;

/** The part of the file each type belongs to. */
export const SCOPE_OF = {
  VISIT_NOTE: "VISITS",
  DIAGNOSIS: "DIAGNOSES",
  LAB_REPORT: "LABS",
  IMAGING: "IMAGING",
  PRESCRIPTION: "PRESCRIPTIONS",
  ALLERGY: "ALLERGIES",
  MEDICATION: "MEDICATIONS",
} as const satisfies Record<NewRecord["type"], RecordScope>;

/** Half-typed years, such as 0002, are real dates too. */
const filterDateSchema = z.iso
  .date()
  .refine((date) => date >= "1900-01-01" && date < "2100-01-01");

/** Both days are included. Either can be left out. */
export const dateRangeSchema = z
  .object({
    from: filterDateSchema.optional(),
    to: filterDateSchema.optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to);

/** Whose file it is: a relative's, or the person's own when left out. */
export const filePatientSchema = z.object({ patientId: z.uuid().optional() });

/** Something new in a file. */
export const addRecordSchema = filePatientSchema.extend({
  record: newRecordSchema,
});
export type AddRecord = z.infer<typeof addRecordSchema>;

export const recordListSchema = pageSchema.extend({
  ...filePatientSchema.shape,
  /** All types when left out. */
  types: z.array(z.enum(RecordType)).min(1).optional(),
  dates: dateRangeSchema.optional(),
  search: z.string().trim().max(100).optional(),
});
export type RecordListInput = z.infer<typeof recordListSchema>;

export const recordIdSchema = z.object({ recordId: z.uuid() });

export const correctionReasonSchema = z.string().trim().min(1).max(500);

/** A patient asks the doctor who wrote a record to correct it. */
export const correctionRequestSchema = recordIdSchema.extend({
  reason: correctionReasonSchema,
});
export type CorrectionRequest = z.infer<typeof correctionRequestSchema>;

/** The whole record as it should be. It becomes a new version (DATA-06). */
export const correctionSchema = correctionRequestSchema.extend({
  record: newRecordSchema,
});
export type Correction = z.infer<typeof correctionSchema>;

export const correctionAnswerSchema = z.object({
  requestId: z.uuid(),
  /** The corrected record, or null to refuse. */
  record: newRecordSchema.nullable(),
});
export type CorrectionAnswer = z.infer<typeof correctionAnswerSchema>;
