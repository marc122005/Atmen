import type { useTranslations } from "next-intl";

import type { Locale } from "~/i18n/config";
import { formatDate, formatNumber } from "~/lib/format";
import type { RecordDetails } from "~/server/services/medical-record";
import type { RecordType } from "../../generated/prisma/enums";

/** What a record says, in words. The same on the screen and in the PDF. */

export type RecordTexts = ReturnType<typeof useTranslations<"records">>;

/** What patients write themselves is a note, not a visit. */
export const getTypeName = (
  t: RecordTexts,
  type: RecordType,
  doctorName: string | null,
) => t(`types.${type === "VISIT_NOTE" && !doctorName ? "NOTE" : type}`);

/** Only what the record has. */
export function getRecordFacts(
  record: RecordDetails,
  t: RecordTexts,
  locale: Locale,
) {
  const { doctorName, clinic, diagnosis, imagingStudy, medication } = record;
  const { allergy, prescription, labReport } = record;
  const showDate = (date: Date | null | undefined) =>
    date && formatDate(date, locale);
  const source = [
    clinic && (locale === "ar" ? clinic.nameAr : clinic.nameEn),
    doctorName && t("doctor", { name: doctorName }),
  ]
    .filter(Boolean)
    .join(" · ");
  const medicationStatus = medication?.isActive
    ? "status.medicationActive"
    : "status.medicationStopped";

  const facts = [
    ["source", source || t("byYou")],
    ["lab", labReport?.labName],
    ["modality", imagingStudy && t(`modality.${imagingStudy.modality}`)],
    ["bodyPart", imagingStudy?.bodyPart],
    ["status", diagnosis && t(`diagnosisStatus.${diagnosis.clinicalStatus}`)],
    ["severity", diagnosis?.severity],
    ["onset", showDate(diagnosis?.onsetDate)],
    ["severity", allergy && t(`severity.${allergy.severity}`)],
    ["category", allergy && t(`category.${allergy.category}`)],
    ["reaction", allergy?.reaction],
    ["dose", medication?.dose],
    ["frequency", medication?.frequency],
    ["status", medication && t(medicationStatus)],
    ["stopped", showDate(medication?.stoppedOn)],
    ["validUntil", showDate(prescription?.validUntil)],
    ["report", imagingStudy?.reportText],
    ["notes", prescription?.notes],
    ["text", record.details],
  ] as const;
  return facts.flatMap(([name, value]) => (value ? [{ name, value }] : []));
}

type LabResult = RecordDetails["labResults"][number];

export const getLabValue = ({
  value,
  unit,
}: Pick<LabResult, "value" | "unit">) =>
  [value, unit].filter(Boolean).join(" ");

export function getLabRange({ refText, refLow, refHigh }: LabResult) {
  if (refText) return refText;
  if (refLow && refHigh) return `${refLow}–${refHigh}`;
  if (refLow) return `≥ ${refLow}`;
  return refHigh && `≤ ${refHigh}`;
}

export type PrescribedMedicine = NonNullable<
  RecordDetails["prescription"]
>["items"][number];

/**
 * In parts, each for its own element. In one text, "20 mg" after an Arabic name would be read as
 * "mg 20".
 */
export const getMedicineName = ({ drugName, strength }: PrescribedMedicine) =>
  [drugName, strength].filter((part) => part !== null);

export const getMedicineUse = (
  { dose, frequency, durationDays, instructions }: PrescribedMedicine,
  t: RecordTexts,
  locale: Locale,
) =>
  [
    dose,
    frequency,
    durationDays === null
      ? null
      : t("details.days", { days: formatNumber(durationDays, locale) }),
    instructions,
  ].filter((part) => part !== null);
