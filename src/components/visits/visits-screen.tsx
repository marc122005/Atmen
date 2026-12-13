"use client";

import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { ChooseTime } from "~/components/visits/choose-time";
import { ReviewVisit } from "~/components/visits/review-visit";
import {
  useRefreshVisits,
  useVisitError,
  useVisitFacts,
} from "~/components/visits/use-visits";
import { type PatientVisit, VisitRow } from "~/components/visits/visit-row";
import { formatDay, formatTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { useTRPC } from "~/trpc/react";

export function VisitsScreen() {
  const t = useTranslations("visits");
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-5">
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      <VisitsCard
        when="upcoming"
        empty={
          <div className="flex flex-col items-start gap-4">
            <p className="text-muted-foreground">{t("noUpcoming")}</p>
            <Button asChild>
              <Link href={PORTALS.patient.book}>{t("book")}</Link>
            </Button>
          </div>
        }
        onDone={setDone}
      />
      <VisitsCard
        when="past"
        empty={<p className="text-muted-foreground">{t("noPast")}</p>}
        onDone={setDone}
      />
    </div>
  );
}

function VisitsCard({
  when,
  empty,
  onDone,
}: {
  when: "upcoming" | "past";
  empty: React.ReactNode;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("visits");
  const trpc = useTRPC();
  const query = useInfiniteQuery(
    trpc.visit.list.infiniteQueryOptions(
      { when },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        // The doctor may have answered since the patient last looked.
        staleTime: 0,
      },
    ),
  );
  const visits = query.data?.pages.flatMap(({ items }) => items);
  return (
    <SettingsCard title={t(when)}>
      {!visits ? (
        <CardPlaceholder
          rows={2}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      ) : visits.length ? (
        <ul className="flex flex-col divide-y">
          {visits.map((visit) =>
            when === "past" ? (
              <VisitRow key={visit.id} visit={visit} isPast>
                {visit.declineReason && (
                  <p className="text-sm break-words">
                    {t("declineReason", { reason: visit.declineReason })}
                  </p>
                )}
                <ReviewVisit visit={visit} onDone={onDone} />
              </VisitRow>
            ) : (
              <VisitRow key={visit.id} visit={visit}>
                <VisitActions visit={visit} onDone={onDone} />
              </VisitRow>
            ),
          )}
        </ul>
      ) : (
        empty
      )}
      {query.hasNextPage && (
        <SubmitButton
          type="button"
          variant="outline"
          size="default"
          className="self-center"
          isSending={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t("more")}
        </SubmitButton>
      )}
    </SettingsCard>
  );
}

/** Answering the doctor, another time, or cancelling. Nothing once the visit has begun. */
function VisitActions({
  visit,
  onDone,
}: {
  visit: PatientVisit;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("visits");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const getFacts = useVisitFacts();
  const [open, setOpen] = useState<"cancel" | "reschedule" | null>(null);
  const finish = (message: string) => ({
    onMutate: () => onDone(null),
    onSuccess: () => {
      setOpen(null);
      onDone(message);
    },
    // Also after an error: the visit may have changed.
    onSettled: refresh,
  });
  const accept = useMutation(
    trpc.visit.acceptProposal.mutationOptions(finish(t("proposal.done"))),
  );
  const cancel = useMutation(
    trpc.visit.cancel.mutationOptions(finish(t("cancel.done"))),
  );
  const reschedule = useMutation(
    trpc.visit.reschedule.mutationOptions(finish(t("reschedule.done"))),
  );

  const { proposedStartsAt, status } = visit;
  if (status !== "REQUESTED" && status !== "CONFIRMED") return null;
  const key = { appointmentId: visit.id, version: visit.version };
  const name = tRecords("doctor", { name: visit.doctorName });
  return (
    <>
      {proposedStartsAt && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sage p-4">
          <p className="min-w-0 flex-1 basis-56 text-sm break-words">
            {t("proposal.body", {
              when: `${formatDay(proposedStartsAt, locale)} · ${formatTime(proposedStartsAt, locale)}`,
            })}
          </p>
          <SubmitButton
            type="button"
            size="default"
            isSending={accept.isPending}
            onClick={() => accept.mutate(key)}
          >
            {t("proposal.accept")}
          </SubmitButton>
        </div>
      )}
      {accept.isError && <AuthAlert>{getError(accept.error)}</AuthAlert>}
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="outline"
          disabled={accept.isPending}
          onClick={() => {
            reschedule.reset();
            setOpen("reschedule");
          }}
        >
          {t("reschedule.open")}
        </Button>
        <Button
          variant="ghost"
          className="text-destructive"
          disabled={accept.isPending}
          onClick={() => {
            cancel.reset();
            setOpen("cancel");
          }}
        >
          {t("cancel.open")}
        </Button>
      </div>
      {open === "cancel" && (
        <ConfirmDialog
          title={t("cancel.title")}
          body={t("cancel.body", { name, when: getFacts(visit) })}
          confirm={t("cancel.confirm")}
          failed={getError(cancel.error)}
          isSending={cancel.isPending}
          onConfirm={() => cancel.mutate(key)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "reschedule" && (
        <ChooseTime
          visit={visit}
          title={t("reschedule.title", { name })}
          description={t("reschedule.body")}
          confirm={t("reschedule.confirm")}
          failed={getError(reschedule.error)}
          isSending={reschedule.isPending}
          onConfirm={(startsAt) => reschedule.mutate({ ...key, startsAt })}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
