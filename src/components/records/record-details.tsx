"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  LabFlagBadge,
  SeverityBadge,
  type TimelineRecord,
  useRecordTypeName,
} from "~/components/records/record-type";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDate, formatNumber } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type MedicalRecord = RouterOutputs["medicalRecord"]["get"];

export function RecordDetails({
  record: { id, title, type, occurredAt, doctorName },
  onClose,
}: {
  record: TimelineRecord;
  onClose: () => void;
}) {
  const t = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const getTypeName = useRecordTypeName();
  const query = useQuery(
    trpc.medicalRecord.get.queryOptions(
      { recordId: id },
      // Asks the server once each time it is opened, so each time is in the audit log.
      { gcTime: 0, staleTime: Infinity },
    ),
  );
  return (
    <RecordSheet
      title={<bdi>{title}</bdi>}
      description={`${formatDate(occurredAt, locale)} · ${getTypeName(type, doctorName)}`}
      onClose={onClose}
    >
      {query.data ? (
        <Content record={query.data} />
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-3">
          <AuthAlert>{t("details.loadFailed")}</AuthAlert>
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t("details.loading")}</span>
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-12" />
          ))}
        </div>
      )}
    </RecordSheet>
  );
}

function Content({ record }: { record: MedicalRecord }) {
  const t = useTranslations("records");
  const { prescription, labResults, files } = record;
  return (
    <>
      <Facts record={record} />
      {labResults.length > 0 && (
        <Part title={t("details.results")}>
          {labResults.map((result) => (
            <LabResult key={result.id} result={result} />
          ))}
        </Part>
      )}
      {prescription && prescription.items.length > 0 && (
        <Part title={t("details.medicines")}>
          {prescription.items.map((item) => (
            <PrescribedMedicine key={item.id} item={item} />
          ))}
        </Part>
      )}
      {files.length > 0 && <Files files={files} />}
    </>
  );
}

/** Only what the record has. */
function Facts({ record }: { record: MedicalRecord }) {
  const t = useTranslations("records");
  const locale = useLocale();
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
    ["severity", allergy && <SeverityBadge severity={allergy.severity} />],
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

  return (
    <dl className="flex flex-col gap-4">
      {facts.map(
        ([name, value], index) =>
          value && (
            <div key={index} className="flex flex-col gap-0.5">
              <dt className="text-[0.8125rem] text-muted-foreground">
                {t(`details.${name}`)}
              </dt>
              <dd className="break-words whitespace-pre-wrap">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Part({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-base">{title}</h3>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}

type Result = MedicalRecord["labResults"][number];

function getRange({ refText, refLow, refHigh }: Result) {
  if (refText) return refText;
  if (refLow && refHigh) return `${refLow}–${refHigh}`;
  if (refLow) return `≥ ${refLow}`;
  return refHigh && `≤ ${refHigh}`;
}

function LabResult({ result }: { result: Result }) {
  const t = useTranslations("records.details");
  const range = getRange(result);
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-bold break-words">
          <bdi>{result.testName}</bdi>
        </p>
        {range && (
          <p className="text-[0.8125rem] text-muted-foreground">
            {/* Kept apart from the text, or Arabic would swap the two numbers. */}
            {t("range", { range: `⁦${range}⁩` })}
          </p>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <bdi dir="ltr" className="font-bold">
          {[result.value, result.unit].filter(Boolean).join(" ")}
        </bdi>
        <LabFlagBadge flag={result.flag} />
      </div>
    </li>
  );
}

function PrescribedMedicine({
  item,
}: {
  item: NonNullable<MedicalRecord["prescription"]>["items"][number];
}) {
  const t = useTranslations("records.details");
  const locale = useLocale();
  const days =
    item.durationDays &&
    t("days", { days: formatNumber(item.durationDays, locale) });
  return (
    <li className="py-3">
      <p className="font-bold break-words">
        <bdi>{[item.drugName, item.strength].filter(Boolean).join(" ")}</bdi>
      </p>
      <p className="text-[0.8125rem] break-words text-muted-foreground">
        {[item.dose, item.frequency, days, item.instructions]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </li>
  );
}

function Files({ files }: Pick<MedicalRecord, "files">) {
  const t = useTranslations("records.details");
  const trpc = useTRPC();
  const getLink = useMutation(trpc.file.getViewUrl.mutationOptions());

  async function open(fileId: string) {
    // Opened right away: browsers block a tab that only opens after waiting.
    const tab = window.open("about:blank", "_blank");
    try {
      const { url } = await getLink.mutateAsync({ fileId });
      if (!tab) return window.location.assign(url);
      tab.opener = null;
      tab.location.replace(url);
    } catch {
      tab?.close(); // Shown below, from `getLink.isError`.
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-base">{t("files")}</h3>
      {getLink.isError && <AuthAlert>{t("fileFailed")}</AuthAlert>}
      <ul className="flex flex-col gap-2">
        {files.map(({ id, originalName }, index) => {
          const name = originalName ?? t("unnamedFile", { number: index + 1 });
          return (
            <li key={id}>
              <Button
                variant="outline"
                aria-label={t("openFile", { name })}
                disabled={getLink.isPending}
                onClick={() => void open(id)}
                className="w-full justify-start"
              >
                <FileText aria-hidden />
                <bdi className="truncate">{name}</bdi>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
