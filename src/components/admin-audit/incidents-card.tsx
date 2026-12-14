"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FilterChips } from "~/components/admin/filter-chips";
import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";
import { formatDateTime } from "~/lib/format";
import { incidentNoteSchema, type IncidentReview } from "~/schemas/admin-audit";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Incident = RouterOutputs["adminAudit"]["incidents"]["items"][number];
type Show = "open" | "reviewed";

const STATUS_LOOK = {
  PENDING_REVIEW: "warning",
  JUSTIFIED: "default",
  UNJUSTIFIED: "destructive",
} as const;

/** Every time an emergency card was opened without consent (AUDIT-09). */
export function IncidentsCard() {
  const t = useTranslations("adminAudit.incidents");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [show, setShow] = useState<Show>("open");
  const [opened, setOpened] = useState<Incident | null>(null);
  const [isDone, setIsDone] = useState(false);
  const query = useInfiniteQuery(
    trpc.adminAudit.incidents.infiniteQueryOptions(
      { isOpen: show === "open" },
      { getNextPageParam: ({ nextCursor }) => nextCursor, staleTime: 0 },
    ),
  );
  const incidents = query.data?.pages.flatMap(({ items }) => items);
  return (
    <Card className="min-w-0 gap-4 border-t-4 border-t-destructive px-4 sm:px-5.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg">{t("title")}</h2>
        <FilterChips
          label={t("show")}
          value={show}
          choices={[
            ["open", t("open")],
            ["reviewed", t("reviewed")],
          ]}
          onChange={setShow}
        />
      </div>
      {isDone && <AuthAlert tone="success">{t("done")}</AuthAlert>}
      {!incidents ? (
        <CardPlaceholder
          rows={2}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      ) : incidents.length ? (
        <ul className="flex flex-col divide-y">
          {incidents.map((incident) => (
            <li
              key={incident.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-bold break-words">
                  <bdi>{incident.name}</bdi>
                </p>
                <p className="text-sm text-muted-foreground">
                  {t.rich("opened", {
                    mrn: incident.mrn,
                    time: formatDateTime(incident.startedAt, locale),
                    number: (text) => <bdi>{text}</bdi>,
                  })}
                </p>
              </div>
              {show === "reviewed" && (
                <Badge variant={STATUS_LOOK[incident.reviewStatus]}>
                  {t(`status.${incident.reviewStatus}`)}
                </Badge>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setIsDone(false);
                  setOpened(incident);
                }}
              >
                {t(show === "open" ? "review" : "details")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-muted-foreground">
          {t(show === "open" ? "noneOpen" : "noneReviewed")}
        </p>
      )}
      {query.isFetchNextPageError ? (
        <CardPlaceholder
          rows={1}
          isError
          onRetry={() => void query.fetchNextPage()}
        />
      ) : (
        query.hasNextPage && (
          <Button
            variant="outline"
            className="self-center"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t("more")}
          </Button>
        )
      )}
      {opened && (
        <IncidentSheet
          incident={opened}
          onClose={() => setOpened(null)}
          onReviewed={async () => {
            await queryClient.invalidateQueries({
              queryKey: trpc.adminAudit.pathKey(),
            });
            setOpened(null);
            setIsDone(true);
          }}
        />
      )}
    </Card>
  );
}

function IncidentSheet({
  incident,
  onClose,
  onReviewed,
}: {
  incident: Incident;
  onClose: () => void;
  onReviewed: () => Promise<void>;
}) {
  const t = useTranslations("adminAudit.incidents");
  const locale = useLocale();
  const { reviewedAt } = incident;
  return (
    <RecordSheet title={t("title")} description={t("about")} onClose={onClose}>
      <dl className="flex flex-col divide-y text-sm">
        {(
          [
            ["who", incident.name],
            ["license", incident.license],
            ["patient", incident.mrn],
            ["method", t(`methods.${incident.method}`)],
            ["startedAt", formatDateTime(incident.startedAt, locale)],
            ["expiresAt", formatDateTime(incident.expiresAt, locale)],
            ["ip", incident.ip],
            ["reason", incident.reason],
            ...(reviewedAt
              ? ([
                  ["verdict", t(`status.${incident.reviewStatus}`)],
                  ["reviewedBy", incident.reviewedByName],
                  ["reviewedAt", formatDateTime(reviewedAt, locale)],
                  ["note", incident.reviewNotes],
                ] as const)
              : []),
          ] as const
        ).map(([name, value]) => (
          <div key={name} className="flex flex-col gap-1 py-3">
            <dt className="text-muted-foreground">{t(`fields.${name}`)}</dt>
            <dd className="font-bold break-words">
              <bdi>{value ?? "—"}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {!reviewedAt && (
        <ReviewForm incidentId={incident.id} onReviewed={onReviewed} />
      )}
    </RecordSheet>
  );
}

function ReviewForm({
  incidentId,
  onReviewed,
}: {
  incidentId: string;
  onReviewed: () => Promise<void>;
}) {
  const t = useTranslations("adminAudit.incidents");
  const trpc = useTRPC();
  const review = useMutation(
    trpc.adminAudit.reviewIncident.mutationOptions({ onSuccess: onReviewed }),
  );
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(incidentNoteSchema),
    defaultValues: { note: "" },
  });
  const answer = (verdict: IncidentReview["verdict"]) =>
    handleSubmit(({ note }) => review.mutate({ incidentId, verdict, note }));
  return (
    <form
      noValidate
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-4"
    >
      <FormField
        control={control}
        name="note"
        label={t("fields.note")}
        error={t("noteError")}
      >
        {({ field, a11y }) => (
          <Textarea {...field} {...a11y} rows={3} maxLength={1_000} />
        )}
      </FormField>
      {review.isError && (
        <AuthAlert>
          {t(
            review.error.message === "ALREADY_REVIEWED"
              ? "alreadyReviewed"
              : "failed",
          )}
        </AuthAlert>
      )}
      <div className="flex flex-wrap gap-2.5">
        <SubmitButton
          type="button"
          isSending={review.isPending}
          onClick={() => void answer("JUSTIFIED")()}
        >
          {t("justified")}
        </SubmitButton>
        <Button
          size="lg"
          variant="destructive"
          disabled={review.isPending}
          onClick={() => void answer("UNJUSTIFIED")()}
        >
          {t("unjustified")}
        </Button>
      </div>
    </form>
  );
}
