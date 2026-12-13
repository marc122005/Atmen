import {
  CircleAlert,
  ClipboardList,
  FileText,
  FlaskConical,
  House,
  type LucideIcon,
  SquareCheckBig,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "~/components/ui/badge";
import type { RouterOutputs } from "~/trpc/react";
import type {
  AllergySeverity,
  LabFlag,
  RecordType,
} from "../../../generated/prisma/enums";

export type TimelineRecord =
  RouterOutputs["medicalRecord"]["list"]["items"][number];

export const RECORD_ICONS: Record<RecordType, LucideIcon> = {
  VISIT_NOTE: House,
  DIAGNOSIS: Stethoscope,
  LAB_REPORT: FlaskConical,
  IMAGING: FileText,
  PRESCRIPTION: ClipboardList,
  ALLERGY: TriangleAlert,
  MEDICATION: SquareCheckBig,
};

/** The filters of the design. Each type is in exactly one. */
export const RECORD_FILTERS = {
  visits: ["VISIT_NOTE", "DIAGNOSIS"],
  labs: ["LAB_REPORT"],
  scans: ["IMAGING"],
  medicines: ["MEDICATION", "PRESCRIPTION"],
  allergies: ["ALLERGY"],
} as const satisfies Record<string, readonly RecordType[]>;
export type RecordFilter = keyof typeof RECORD_FILTERS;

/** What patients write themselves is a note, not a visit. */
export function useRecordTypeName() {
  const t = useTranslations("records.types");
  return (type: RecordType, doctorName: string | null) =>
    t(type === "VISIT_NOTE" && !doctorName ? "NOTE" : type);
}

const SEVERITY_LOOK = {
  MILD: "secondary",
  MODERATE: "warning",
  SEVERE: "destructive",
  LIFE_THREATENING: "destructive",
} as const satisfies Record<AllergySeverity, string>;

/** An icon and a word, never only a color (UI-05). */
export function SeverityBadge({ severity }: { severity: AllergySeverity }) {
  const t = useTranslations("records.severity");
  return (
    <Badge variant={SEVERITY_LOOK[severity]}>
      <TriangleAlert aria-hidden />
      {t(severity)}
    </Badge>
  );
}

export function LabFlagBadge({ flag }: { flag: LabFlag }) {
  const t = useTranslations("records.flag");
  if (flag === "NORMAL") return <Badge>{t(flag)}</Badge>;
  return (
    <Badge variant="destructive">
      <CircleAlert aria-hidden />
      {t(flag)}
    </Badge>
  );
}

/** The most important thing about a record, next to its title. */
export function RecordBadge({ record }: { record: TimelineRecord }) {
  const t = useTranslations("records");
  const { allergySeverity, isLabNormal, isMedicationActive, diagnosisStatus } =
    record;
  if (allergySeverity) return <SeverityBadge severity={allergySeverity} />;
  if (isLabNormal === true) return <Badge>{t("status.labNormal")}</Badge>;
  if (isLabNormal === false)
    return (
      <Badge variant="destructive">
        <CircleAlert aria-hidden />
        {t("status.labAbnormal")}
      </Badge>
    );
  if (isMedicationActive !== null)
    return (
      <Badge variant={isMedicationActive ? "default" : "secondary"}>
        {t(
          isMedicationActive
            ? "status.medicationActive"
            : "status.medicationStopped",
        )}
      </Badge>
    );
  if (diagnosisStatus)
    return (
      <Badge variant="secondary">
        {t(`diagnosisStatus.${diagnosisStatus}`)}
      </Badge>
    );
  if (record.type === "VISIT_NOTE" && record.doctorName)
    return <Badge variant="secondary">{t("status.visitDone")}</Badge>;
  return null;
}
