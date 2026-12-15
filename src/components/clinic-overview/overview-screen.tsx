"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { BarChart } from "~/components/charts/bar-chart";
import { Tile } from "~/components/charts/tile";
import { BookSheet } from "~/components/clinic-calendar/book-sheet";
import {
  type CalendarDoctor,
  useClinicDay,
  useClinicRequests,
} from "~/components/clinic-calendar/use-clinic-visits";
import { VisitSheet } from "~/components/clinic-calendar/visit-sheet";
import {
  getWaitMinutes,
  WaitingRoom,
} from "~/components/clinic-overview/waiting-room";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  formatDay,
  formatDayAndMonth,
  formatMoney,
  formatTime,
} from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { fromCairoLocal, toCairo } from "~/lib/time";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

const MINUTE = 60_000;

/** Today in one branch: the numbers, and who is waiting. */
export function OverviewScreen({
  clinicName,
  branchId,
}: {
  clinicName: string;
  branchId: string;
}) {
  const t = useTranslations("clinicOverview");
  const tCalendar = useTranslations("clinicCalendar");
  const locale = useLocale();
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  const day = useClinicDay(branchId, today, { isLive: true });
  const overview = useQuery(
    trpc.clinicOverview.get.queryOptions({ branchId }, { staleTime: MINUTE }),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [isBooking, setIsBooking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const doctors = day.data;
  // Also when nothing changed, so the minutes go on.
  const now = new Date(day.dataUpdatedAt);
  const visits = doctors?.flatMap(({ visits }) => visits);
  const waits =
    visits
      ?.filter(({ status }) => status === "CHECKED_IN")
      .map((visit) => getWaitMinutes(visit, now)) ?? [];
  const opened = doctors?.find(({ visits }) =>
    visits.some(({ id }) => id === openId),
  );
  const openedVisit = opened?.visits.find(({ id }) => id === openId);
  const {
    openHours,
    isClosed,
    income,
    incomeChange,
    onShift,
    doctorCount,
    week,
  } = overview.data ?? {};
  const time = (hour: string) =>
    formatTime(fromCairoLocal(today, hour), locale);
  const failed = (query: { isError: boolean }) =>
    query.isError ? null : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide break-words text-primary uppercase">
            {clinicName}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">
            {formatDay(fromCairoLocal(today, "12:00"), locale)}
            {openHours &&
              ` · ${t("open", {
                from: time(openHours.startTime),
                to: time(openHours.endTime),
              })}`}
            {isClosed && ` · ${t("closed")}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="outline" size="lg">
            <Link href={PORTALS.clinic.patients}>
              <Plus aria-hidden />
              {t("register")}
            </Link>
          </Button>
          <Button
            size="lg"
            disabled={!doctors?.some(({ canBook }) => canBook)}
            onClick={() => {
              setMessage(null);
              setIsBooking(true);
            }}
          >
            <Plus aria-hidden />
            {tCalendar("new")}
          </Button>
        </div>
      </div>
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          name={t("appointments")}
          value={visits?.length ?? failed(day)}
          detail={t("notConfirmed", {
            count:
              visits?.filter(({ status }) => status === "REQUESTED").length ??
              0,
          })}
        />
        <Tile
          name={t("waiting")}
          value={visits ? waits.length : failed(day)}
          detail={
            waits.length
              ? t("averageWait", {
                  minutes: Math.round(
                    waits.reduce((sum, wait) => sum + wait, 0) / waits.length,
                  ),
                })
              : t("nobodyWaits")
          }
          isUrgent={waits.length > 0}
        />
        <Tile
          name={t("onShift")}
          value={onShift?.length ?? failed(overview)}
          detail={t("ofDoctors", { count: doctorCount ?? 0 })}
        />
        <Tile
          name={t("income")}
          value={
            income === undefined
              ? failed(overview)
              : formatMoney(income, locale)
          }
          detail={
            incomeChange == null
              ? null
              : t("incomeChange", {
                  change: `${incomeChange > 0 ? "+" : ""}${incomeChange}%`,
                })
          }
        />
      </dl>
      <div className="grid items-start gap-5 xl:grid-cols-[1.38fr_1fr]">
        <WaitingRoom
          day={day}
          now={now}
          onOpen={(id) => {
            setMessage(null);
            setOpenId(id);
          }}
        />
        <div className="flex min-w-0 flex-col gap-5">
          <RequestsCard />
          <SettingsCard title={t("week")}>
            {week ? (
              <BarChart
                bars={week.map(({ date, count }) => ({
                  id: date,
                  name: formatDayAndMonth(
                    fromCairoLocal(date, "12:00"),
                    locale,
                  )[0]!,
                  value: count,
                  text: String(count),
                  isCurrent: date === today,
                }))}
              />
            ) : (
              <CardPlaceholder
                rows={3}
                isError={overview.isError}
                onRetry={() => void overview.refetch()}
              />
            )}
          </SettingsCard>
          <SettingsCard title={t("onShift")}>
            {onShift && doctors ? (
              <OnShift onShift={onShift} doctors={doctors} now={now} />
            ) : (
              <CardPlaceholder
                rows={3}
                isError={overview.isError || day.isError}
                onRetry={() => {
                  void overview.refetch();
                  void day.refetch();
                }}
              />
            )}
          </SettingsCard>
        </div>
      </div>
      {opened && openedVisit && (
        <VisitSheet
          doctorName={opened.name}
          visit={openedVisit}
          onClose={() => setOpenId(null)}
          onDone={(text) => {
            setOpenId(null);
            setMessage(text);
          }}
        />
      )}
      {isBooking && doctors && (
        <BookSheet
          branchId={branchId}
          date={today}
          doctors={doctors.filter(({ canBook }) => canBook)}
          onClose={() => setIsBooking(false)}
          onBooked={(text) => {
            setIsBooking(false);
            setMessage(text);
          }}
        />
      )}
    </div>
  );
}

/** From now on, whatever the day or the branch: nobody looks for them day by day. */
function RequestsCard() {
  const t = useTranslations("clinicRequests");
  const { data, isError, refetch } = useClinicRequests({ isLive: true });
  return (
    <SettingsCard title={t("title")}>
      {data ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p
            className={
              data.total
                ? "font-bold text-destructive"
                : "text-muted-foreground"
            }
          >
            {t("count", { count: data.total })}
          </p>
          <Button asChild variant="outline">
            <Link href={ROUTES.clinicRequests}>{t("open")}</Link>
          </Button>
        </div>
      ) : (
        <CardPlaceholder
          rows={1}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}

function OnShift({
  onShift,
  doctors,
  now,
}: {
  onShift: RouterOutputs["clinicOverview"]["get"]["onShift"];
  doctors: CalendarDoctor[];
  now: Date;
}) {
  const t = useTranslations("clinicOverview");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const working = onShift.flatMap(({ doctorId, startsAt }) => {
    const doctor = doctors.find((item) => item.doctorId === doctorId);
    return doctor ? { ...doctor, startsAt } : [];
  });
  if (!working.length)
    return <p className="text-muted-foreground">{t("nobodyOnShift")}</p>;
  return (
    <ul className="flex flex-col divide-y">
      {working.map(({ doctorId, name, room, startsAt, visits }) => (
        <li
          key={doctorId}
          className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
        >
          <p className="min-w-0 break-words">
            <strong>{tRecords("doctor", { name })}</strong>
            {room && ` · ${room}`}
          </p>
          {startsAt > now ? (
            <Badge variant="secondary">
              {t("starts", { time: formatTime(startsAt, locale) })}
            </Badge>
          ) : (
            <Badge>{t("visits", { count: visits.length })}</Badge>
          )}
        </li>
      ))}
    </ul>
  );
}
