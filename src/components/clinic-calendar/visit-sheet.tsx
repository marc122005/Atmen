"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { STATUS_LOOK } from "~/components/clinic-calendar/calendar-screen";
import {
  ProposedTime,
  RequestButtons,
  RequestDialogs,
  useRequestAnswers,
} from "~/components/clinic-calendar/request-answers";
import {
  type ClinicVisit,
  useVisitStep,
} from "~/components/clinic-calendar/use-clinic-visits";
import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { ChooseTime } from "~/components/visits/choose-time";
import {
  useRefreshVisits,
  useVisitError,
  useVisitFacts,
} from "~/components/visits/use-visits";
import { formatMoney } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { toCairo } from "~/lib/time";
import { NEXT_STEPS } from "~/schemas/visit";
import { useTRPC } from "~/trpc/react";

/** Makes the invoice of a completed visit, or opens the one it has. */
const toInvoice = (visitId: string) =>
  `${PORTALS.clinic.finance}?visit=${visitId}`;

/** One visit. The clinic answers a request, can move or cancel it until it begins, and follows the patient on the day itself. */
export function VisitSheet({
  doctorName,
  visit,
  onClose,
  onDone,
}: {
  doctorName: string;
  visit: ClinicVisit;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations("clinicCalendar");
  const tSchedule = useTranslations("schedule");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const router = useRouter();
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const getFacts = useVisitFacts();
  const [open, setOpen] = useState<"cancel" | "move" | "missed" | null>(null);
  const step = useVisitStep();
  const answers = useRequestAnswers(visit, onDone);
  const finish = (message: string) => ({
    onSuccess: () => onDone(message),
    // Also after an error: the visit may have changed.
    onSettled: refresh,
  });
  const move = useMutation(
    trpc.clinicCalendar.move.mutationOptions(finish(t("move.done"))),
  );
  const cancel = useMutation(
    trpc.clinicCalendar.cancel.mutationOptions(finish(t("cancel.done"))),
  );

  const { status, startsAt, patientName, feePiasters } = visit;
  const doctor = tRecords("doctor", { name: doctorName });
  const key = { appointmentId: visit.id, version: visit.version };
  const now = new Date();
  const canChange =
    (status === "REQUESTED" || status === "CONFIRMED") && startsAt > now;
  const canAnswer = canChange && visit.isForClinic;
  const steps =
    toCairo(startsAt).date <= toCairo(now).date
      ? NEXT_STEPS[status].filter(
          (next) => next !== "NO_SHOW" || startsAt <= now,
        )
      : [];
  const save = async (next: (typeof steps)[number]) => {
    try {
      await step.save(visit, next);
    } catch {
      return; // `step.error` says why.
    }
    onDone(t("stepSaved", { name: patientName }));
    if (next === "COMPLETED") router.push(toInvoice(visit.id));
  };
  if (answers.open === "propose")
    return <RequestDialogs request={visit} answers={answers} />;
  if (open === "move")
    return (
      <ChooseTime
        visit={visit}
        title={t("move.title", { name: patientName })}
        description={t("move.body", { doctor })}
        confirm={t("move.confirm")}
        failed={getError(move.error)}
        isSending={move.isPending}
        onConfirm={(next) => move.mutate({ ...key, startsAt: next })}
        onClose={() => setOpen(null)}
      />
    );
  return (
    <RecordSheet
      title={<bdi>{patientName}</bdi>}
      description={`${doctor} · ${getFacts(visit)}`}
      onClose={onClose}
    >
      <Badge variant={STATUS_LOOK[status]}>{t(`status.${status}`)}</Badge>
      {feePiasters !== null && (
        <dl>
          <dt className="text-[0.8125rem] text-muted-foreground">{t("fee")}</dt>
          <dd>{formatMoney(feePiasters, locale)}</dd>
        </dl>
      )}
      {step.error && open !== "missed" && (
        <AuthAlert>{getError(step.error)}</AuthAlert>
      )}
      {steps.length > 0 && (
        <div className="flex flex-col gap-2.5">
          {steps.map((next, index) => (
            <SubmitButton
              key={next}
              type="button"
              size="default"
              variant={index === 0 ? "default" : "outline"}
              disabled={step.isPending}
              isSending={step.isSaving(visit.id, next)}
              onClick={() => {
                step.reset();
                if (next === "NO_SHOW") setOpen("missed");
                else void save(next);
              }}
            >
              {tSchedule(`steps.${next}`)}
            </SubmitButton>
          ))}
        </div>
      )}
      {canAnswer && (
        <>
          <ProposedTime startsAt={visit.proposedStartsAt} />
          <RequestButtons answers={answers} />
          <RequestDialogs request={visit} answers={answers} />
        </>
      )}
      {canChange && !canAnswer && (
        <div className="flex flex-col gap-2.5">
          <Button
            variant={steps.length ? "outline" : "default"}
            disabled={step.isPending}
            onClick={() => {
              move.reset();
              setOpen("move");
            }}
          >
            {t("move.open")}
          </Button>
          <Button
            variant="ghost"
            className="text-destructive"
            disabled={step.isPending}
            onClick={() => {
              cancel.reset();
              setOpen("cancel");
            }}
          >
            {t("cancel.open")}
          </Button>
        </div>
      )}
      {status === "COMPLETED" && (
        <Button asChild>
          <Link href={toInvoice(visit.id)}>{t("invoice")}</Link>
        </Button>
      )}
      {!canChange && !steps.length && status !== "COMPLETED" && (
        <p className="text-sm text-muted-foreground">{t("tooLate")}</p>
      )}
      {open === "missed" && (
        <ConfirmDialog
          title={tSchedule("missed.title", { name: patientName })}
          body={tSchedule("missed.body")}
          confirm={tSchedule("steps.NO_SHOW")}
          failed={getError(step.error)}
          isSending={step.isPending}
          onConfirm={() => void save("NO_SHOW")}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "cancel" && (
        <ConfirmDialog
          title={t("cancel.title")}
          body={t("cancel.body", { name: patientName, doctor })}
          confirm={t("cancel.open")}
          failed={getError(cancel.error)}
          isSending={cancel.isPending}
          onConfirm={() => cancel.mutate(key)}
          onClose={() => setOpen(null)}
        />
      )}
    </RecordSheet>
  );
}
