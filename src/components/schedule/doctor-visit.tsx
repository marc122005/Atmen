"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { SubmitButton } from "~/components/forms/submit-button";
import { RequestAccess } from "~/components/patients/request-access";
import { RecordSheet } from "~/components/records/record-sheet";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  useRefreshVisits,
  useVisitError,
  useVisitFacts,
} from "~/components/visits/use-visits";
import { formatDate, formatMoney, formatTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { getAge, toCairo } from "~/lib/time";
import { NEXT_STEPS } from "~/schemas/visit";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type DoctorVisit = RouterOutputs["visit"]["schedule"][number];

const STATUS_BADGES = {
  REQUESTED: "warning",
  CONFIRMED: "secondary",
  CHECKED_IN: "destructive",
  IN_PROGRESS: "default",
  COMPLETED: "secondary",
  CANCELLED: "secondary",
  DECLINED: "secondary",
  NO_SHOW: "destructive",
} as const satisfies Record<DoctorVisit["status"], string>;

/** "Salma Hassan, 34". A clinic doesn't always know someone's age. */
export function usePersonName() {
  const t = useTranslations("requests");
  return ({
    patientName: name,
    dateOfBirth,
  }: Pick<DoctorVisit, "patientName" | "dateOfBirth">) =>
    dateOfBirth
      ? t("person", { name, age: getAge(dateOfBirth, new Date()) })
      : name;
}

/** The visits of one day. Each opens its details. */
export function VisitList({
  visits,
  nextId,
  onOpen,
}: {
  visits: DoctorVisit[];
  /** The one that comes next today. */
  nextId?: string;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const getName = usePersonName();
  return (
    <ul className="flex flex-col divide-y">
      {visits.map((visit) => (
        <li key={visit.id}>
          <button
            type="button"
            onClick={() => onOpen(visit.id)}
            className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md py-3.5 text-start outline-none hover:bg-sage/50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="w-20 shrink-0 text-[0.9375rem] font-bold text-primary">
              {formatTime(visit.startsAt, locale)}
            </span>
            <span className="min-w-0 flex-1 basis-40">
              <span className="block font-bold break-words">
                {getName(visit)}
              </span>
              {visit.reason && (
                <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground">
                  {visit.reason}
                </span>
              )}
            </span>
            <span className="flex flex-wrap gap-2">
              <Badge variant="secondary">{t(`types.${visit.visitType}`)}</Badge>
              {visit.id === nextId ? (
                <Badge variant="secondary">{t("next")}</Badge>
              ) : (
                visit.status !== "CONFIRMED" && (
                  <Badge variant={STATUS_BADGES[visit.status]}>
                    {t(`status.${visit.status}`)}
                  </Badge>
                )
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Everything about one visit, and what can happen to it next. */
export function VisitDetails({
  visit,
  onClose,
}: {
  visit: DoctorVisit;
  onClose: () => void;
}) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const getFacts = useVisitFacts();
  const getName = usePersonName();
  const [isAsking, setIsAsking] = useState(false);
  const setStep = useMutation(
    trpc.visit.setStep.mutationOptions({
      onSuccess: () => setIsAsking(false),
      // Also after an error: the visit may have changed.
      onSettled: refresh,
    }),
  );

  const now = new Date();
  const { status, startsAt, sharedUntil, reason, roomName, feePiasters } =
    visit;
  const isDue = toCairo(startsAt).date <= toCairo(now).date;
  const steps = isDue
    ? NEXT_STEPS[status].filter((step) => step !== "NO_SHOW" || startsAt <= now)
    : [];
  const save = (step: (typeof steps)[number]) =>
    setStep.mutate({
      appointmentId: visit.id,
      version: visit.version,
      status: step,
    });
  const details = [
    [t("reason"), reason ?? t("noReason")],
    [t("room"), roomName],
    [t("fee"), feePiasters === null ? null : formatMoney(feePiasters, locale)],
    [
      t("records"),
      sharedUntil
        ? t("sharedUntil", { date: formatDate(sharedUntil, locale) })
        : t("notShared"),
    ],
  ] as const;
  return (
    <RecordSheet
      title={getName(visit)}
      description={getFacts({ ...visit, place: visit.clinic })}
      onClose={onClose}
    >
      <Badge variant={STATUS_BADGES[status]}>{t(`status.${status}`)}</Badge>
      <dl className="flex flex-col gap-4">
        {details.map(
          ([name, value]) =>
            value !== null && (
              <div key={name}>
                <dt className="text-[0.8125rem] text-muted-foreground">
                  {name}
                </dt>
                <dd className="break-words whitespace-pre-line">{value}</dd>
              </div>
            ),
        )}
      </dl>
      {visit.patientId &&
        (sharedUntil ? (
          <Button asChild variant="outline">
            <Link href={`${PORTALS.doctor.patientRecord}/${visit.patientId}`}>
              {t("openRecord")}
            </Link>
          </Button>
        ) : (
          <RequestAccess patientId={visit.patientId} variant="outline">
            {t("requestAccess")}
          </RequestAccess>
        ))}
      {setStep.isError && !isAsking && (
        <AuthAlert>{getError(setStep.error)}</AuthAlert>
      )}
      {status === "REQUESTED" ? (
        <Button asChild>
          <Link href={PORTALS.doctor.requests}>{t("answer")}</Link>
        </Button>
      ) : steps.length ? (
        <div className="flex flex-col gap-2.5">
          {steps.map((step, index) => (
            <SubmitButton
              key={step}
              type="button"
              size="default"
              variant={index === 0 ? "default" : "outline"}
              disabled={setStep.isPending}
              isSending={setStep.isPending && setStep.variables.status === step}
              onClick={() => {
                setStep.reset();
                if (step === "NO_SHOW") setIsAsking(true);
                else save(step);
              }}
            >
              {t(`steps.${step}`)}
            </SubmitButton>
          ))}
        </div>
      ) : (
        !isDue && <p className="text-sm text-muted-foreground">{t("early")}</p>
      )}
      {isAsking && (
        <ConfirmDialog
          title={t("missed.title", { name: visit.patientName })}
          body={t("missed.body")}
          confirm={t("steps.NO_SHOW")}
          failed={getError(setStep.error)}
          isSending={setStep.isPending}
          onConfirm={() => save("NO_SHOW")}
          onClose={() => setIsAsking(false)}
        />
      )}
    </RecordSheet>
  );
}
