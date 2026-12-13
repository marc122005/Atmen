"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SubmitButton } from "~/components/forms/submit-button";
import { PrintPrescription } from "~/components/records/print-prescription";
import { ReasonField, RecordForm } from "~/components/records/record-form";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  LabFlagBadge,
  SeverityBadge,
  type TimelineRecord,
} from "~/components/records/record-type";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDate } from "~/lib/format";
import {
  getLabRange,
  getLabValue,
  getMedicineName,
  getMedicineUse,
  getRecordFacts,
  getTypeName,
} from "~/lib/record-facts";
import { getDirection } from "~/lib/text-direction";
import { correctionRequestSchema } from "~/schemas/medical-record";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type MedicalRecord = RouterOutputs["medicalRecord"]["get"];

/** Reads a record, its previous versions, and corrects it or asks for a correction. */
export function RecordPanel({
  record: shown,
  startsCorrecting,
  onClose,
  onCorrected,
}: {
  record: TimelineRecord;
  startsCorrecting: boolean;
  onClose: () => void;
  onCorrected: (how: "saved" | "sent") => void;
}) {
  const t = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const [isCorrecting, setIsCorrecting] = useState(startsCorrecting);
  /** The versions that were opened, from the newest one to the one on the screen. */
  const [versions, setVersions] = useState([shown.id]);
  const query = useQuery(
    trpc.medicalRecord.get.queryOptions(
      { recordId: versions.at(-1)! },
      // Asks the server once each time it is opened, so each time is in the audit log.
      { gcTime: 0, staleTime: Infinity },
    ),
  );
  const { title, type, occurredAt, doctorName } = query.data ?? shown;
  const how = isCorrecting ? query.data?.canCorrect : null;

  return (
    <RecordSheet
      title={
        how ? (
          t("correction.title", { title: `\u2068${title}\u2069` })
        ) : (
          <bdi>{title}</bdi>
        )
      }
      description={
        how
          ? t(how === "directly" ? "correction.body" : "correction.askBody")
          : `${formatDate(occurredAt, locale)} · ${getTypeName(t, type, doctorName)}`
      }
      onClose={onClose}
    >
      {query.data && how ? (
        <>
          {how === "directly" ? (
            <RecordForm
              corrected={query.data}
              onSaved={() => onCorrected("saved")}
            />
          ) : (
            <AskForCorrection
              recordId={query.data.id}
              onSent={() => onCorrected("sent")}
            />
          )}
          <Button variant="ghost" onClick={() => setIsCorrecting(false)}>
            {t("correction.back")}
          </Button>
        </>
      ) : query.data ? (
        <>
          <Version
            record={query.data}
            onOpenPrevious={(id) => setVersions([...versions, id])}
            onOpenNewer={
              versions.length > 1
                ? () => setVersions(versions.slice(0, -1))
                : undefined
            }
          />
          <Content record={query.data} />
          {query.data.canCorrect && (
            <Button variant="outline" onClick={() => setIsCorrecting(true)}>
              {t(`correction.${query.data.canCorrect}`)}
            </Button>
          )}
        </>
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

/** Which version this is, and what happened to it. */
function Version({
  record: { isCurrent, correction, previousId, request },
  onOpenPrevious,
  onOpenNewer,
}: {
  record: MedicalRecord;
  onOpenPrevious: (recordId: string) => void;
  onOpenNewer?: () => void;
}) {
  const t = useTranslations("records.correction");
  const locale = useLocale();
  const asked = isCurrent && request?.status !== "ACCEPTED" ? request : null;
  if (isCurrent && !correction && !asked) return null;
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border bg-secondary p-4 text-sm">
      {!isCurrent && <p className="font-bold">{t("isPrevious")}</p>}
      {correction && (
        <div>
          <p className="font-bold">
            {t("correctedOn", {
              date: formatDate(correction.createdAt, locale),
            })}
          </p>
          <p className="break-words whitespace-pre-wrap">
            {t("why", { reason: `\u2068${correction.reason}\u2069` })}
          </p>
        </div>
      )}
      {asked && asked.status !== "ACCEPTED" && (
        <div>
          <p className="font-bold">
            {t(asked.status, { date: formatDate(asked.createdAt, locale) })}
          </p>
          <p className="break-words whitespace-pre-wrap">
            {t("why", { reason: `\u2068${asked.reason}\u2069` })}
          </p>
        </div>
      )}
      {(previousId ?? onOpenNewer) && (
        <div className="flex flex-wrap gap-2">
          {onOpenNewer && (
            <Button variant="outline" size="sm" onClick={onOpenNewer}>
              {t("seeNewer")}
            </Button>
          )}
          {previousId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenPrevious(previousId)}
            >
              {t("seePrevious")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

const askSchema = correctionRequestSchema.pick({ reason: true });

function AskForCorrection({
  recordId,
  onSent,
}: {
  recordId: string;
  onSent: () => void;
}) {
  const t = useTranslations("records.correction");
  const trpc = useTRPC();
  const ask = useMutation(
    trpc.medicalRecord.requestCorrection.mutationOptions(),
  );
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(askSchema),
    defaultValues: { reason: "" },
  });
  const submit = handleSubmit(async ({ reason }) => {
    try {
      await ask.mutateAsync({ recordId, reason });
    } catch {
      return; // Shown below, from `ask.isError`.
    }
    onSent();
  });
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <ReasonField control={control} name="reason" label={t("askReason")} />
      {ask.isError && <AuthAlert>{t("sendFailed")}</AuthAlert>}
      <SubmitButton
        isSending={formState.isSubmitting}
        disabled={formState.isSubmitting}
      >
        {t("send")}
      </SubmitButton>
    </form>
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
      {record.privateNote && (
        <section className="flex flex-col gap-1 rounded-md border bg-secondary p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-bold">
            <Lock aria-hidden className="size-3.5" />
            {t("details.privateNote")}
          </h3>
          <p className="text-sm break-words whitespace-pre-wrap">
            <bdi>{record.privateNote}</bdi>
          </p>
        </section>
      )}
      {/* What a patient copied from paper has no doctor here to answer for it. */}
      {prescription && record.doctorName && (
        <PrintPrescription recordId={record.id} />
      )}
    </>
  );
}

function Facts({ record }: { record: MedicalRecord }) {
  const t = useTranslations("records");
  const facts = getRecordFacts(record, t, useLocale());
  return (
    <dl className="flex flex-col gap-4">
      {facts.map(({ name, value }, index) => (
        <div key={index} className="flex flex-col gap-0.5">
          <dt className="text-[0.8125rem] text-muted-foreground">
            {t(`details.${name}`)}
          </dt>
          <dd className="break-words whitespace-pre-wrap">
            {name === "severity" && record.allergy ? (
              <SeverityBadge severity={record.allergy.severity} />
            ) : (
              <bdi>{value}</bdi>
            )}
          </dd>
        </div>
      ))}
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

function LabResult({ result }: { result: Result }) {
  const t = useTranslations("records.details");
  const range = getLabRange(result);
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
          {getLabValue(result)}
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
  const t = useTranslations("records");
  const locale = useLocale();
  return (
    <li className="py-3">
      <p className="font-bold break-words">
        {/* In the direction of the name, so its strength comes after it. */}
        <bdi dir={getDirection(item.drugName)}>
          <Parts parts={getMedicineName(item)} separator=" " />
        </bdi>
      </p>
      <p className="text-[0.8125rem] break-words text-muted-foreground">
        <Parts parts={getMedicineUse(item, t, locale)} separator=" · " />
      </p>
    </li>
  );
}

const Parts = ({ parts, separator }: { parts: string[]; separator: string }) =>
  parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && separator}
      <bdi>{part}</bdi>
    </Fragment>
  ));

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
