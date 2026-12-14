"use client";

import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  canCheckIn,
  type CalendarDoctor,
  type ClinicVisit,
  useVisitStep,
} from "~/components/clinic-calendar/use-clinic-visits";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { useVisitError } from "~/components/visits/use-visits";
import { formatTime } from "~/lib/format";
import { getInitials } from "~/lib/initials";

const MINUTE = 60_000;
/** From here on it is a long wait. */
const LONG_WAIT_MINUTES = 5;

/** How long someone has been waiting. Never negative: the clocks may differ a little. */
export const getWaitMinutes = (
  { checkedInAt, startsAt }: ClinicVisit,
  now: Date,
) =>
  Math.max(
    0,
    Math.floor((now.getTime() - (checkedInAt ?? startsAt).getTime()) / MINUTE),
  );

type Line = ClinicVisit & { doctor: CalendarDoctor };

/** Who is with a doctor, who waits, who still has to come, and who is done. */
export function WaitingRoom({
  day: { data, isError, refetch },
  now,
  onOpen,
}: {
  day: {
    data: CalendarDoctor[] | undefined;
    isError: boolean;
    refetch: () => unknown;
  };
  now: Date;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("clinicOverview.room");
  const step = useVisitStep();
  const getError = useVisitError();
  const lines: Line[] =
    data?.flatMap((doctor) =>
      doctor.visits.map((visit) => ({ ...visit, doctor })),
    ) ?? [];
  const byTime = (get: (line: Line) => Date) => (a: Line, b: Line) =>
    get(a).getTime() - get(b).getTime();
  const of = (status: ClinicVisit["status"]) =>
    lines
      .filter((line) => line.status === status)
      .sort(byTime(({ startsAt }) => startsAt));
  const here = [
    ...of("IN_PROGRESS"),
    // Whoever came first is first.
    ...of("CHECKED_IN").sort(
      byTime(({ checkedInAt, startsAt }) => checkedInAt ?? startsAt),
    ),
  ];
  const expected = of("CONFIRMED");
  const done = of("COMPLETED");

  return (
    <SettingsCard
      title={t("title")}
      badge={data && !isError && <Badge>{t("live")}</Badge>}
    >
      {!data ? (
        <CardPlaceholder
          rows={5}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          {isError && (
            <CardPlaceholder rows={1} isError onRetry={() => void refetch()} />
          )}
          {step.error && <AuthAlert>{getError(step.error)}</AuthAlert>}
          {here.length ? (
            <Lines lines={here} now={now} onOpen={onOpen} />
          ) : (
            <p className="text-muted-foreground">{t("empty")}</p>
          )}
          {expected.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className="text-base">{t("expected")}</h3>
              <Lines lines={expected} now={now} onOpen={onOpen}>
                {(visit) =>
                  canCheckIn(visit) && (
                    <SubmitButton
                      type="button"
                      variant="outline"
                      size="default"
                      aria-label={t("checkInOne", { name: visit.patientName })}
                      disabled={step.isPending}
                      isSending={step.isSaving(visit.id, "CHECKED_IN")}
                      onClick={() =>
                        // The error is shown above.
                        void step.save(visit, "CHECKED_IN").catch(() => null)
                      }
                    >
                      {t("checkIn")}
                    </SubmitButton>
                  )
                }
              </Lines>
            </section>
          )}
          {done.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className="text-base">{t("done", { count: done.length })}</h3>
              <Lines lines={done} now={now} onOpen={onOpen} />
            </section>
          )}
        </>
      )}
    </SettingsCard>
  );
}

function Lines({
  lines,
  now,
  onOpen,
  children,
}: {
  lines: Line[];
  now: Date;
  onOpen: (id: string) => void;
  /** At the end of a line. */
  children?: (visit: Line) => React.ReactNode;
}) {
  const tRecords = useTranslations("records");
  return (
    <ul className="flex flex-col divide-y">
      {lines.map((visit) => {
        const { id, patientName, doctor } = visit;
        return (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
          >
            <button
              type="button"
              onClick={() => onOpen(id)}
              className="flex min-h-11 min-w-0 flex-1 basis-48 cursor-pointer items-center gap-3 rounded-md text-start outline-none hover:bg-sage/50 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-9">
                <AvatarFallback aria-hidden>
                  {getInitials(patientName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0">
                <span className="block font-bold break-words">
                  <bdi>{patientName}</bdi>
                </span>
                <span className="block text-[0.8125rem] break-words text-muted-foreground">
                  {[tRecords("doctor", { name: doctor.name }), doctor.room]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <StateBadge visit={visit} now={now} />
              {children?.(visit)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function StateBadge({ visit, now }: { visit: Line; now: Date }) {
  const t = useTranslations("clinicOverview.room");
  const tStatus = useTranslations("clinicCalendar.status");
  const locale = useLocale();
  if (visit.status === "CONFIRMED")
    return (
      <Badge variant="secondary">{formatTime(visit.startsAt, locale)}</Badge>
    );
  if (visit.status !== "CHECKED_IN")
    return (
      <Badge variant={visit.status === "COMPLETED" ? "secondary" : "default"}>
        {tStatus(visit.status)}
      </Badge>
    );
  const minutes = getWaitMinutes(visit, now);
  return (
    <Badge variant={minutes >= LONG_WAIT_MINUTES ? "warning" : "secondary"}>
      {minutes ? t("wait", { minutes }) : t("justArrived")}
    </Badge>
  );
}
