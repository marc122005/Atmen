"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ExceptionsCard } from "~/components/doctor-profile/exceptions-card";
import { HoursCard } from "~/components/doctor-profile/hours-card";
import { useDoctorSchedule } from "~/components/doctor-profile/use-doctor";
import { VisitDetails } from "~/components/schedule/doctor-visit";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDay, formatDayRange, formatMonth } from "~/lib/format";
import {
  getRange,
  movePeriod,
  SCHEDULE_VIEWS,
  type ScheduleView,
} from "~/lib/schedule-range";
import { addDays, fromCairoLocal, toCairo } from "~/lib/time";
import { useTRPC } from "~/trpc/react";

const ScheduleCalendar = dynamic(
  () => import("~/components/schedule/schedule-calendar"),
  { loading: () => <Skeleton className="h-60" /> },
);

export function ScheduleScreen() {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  const [view, setView] = useState<ScheduleView>("week");
  const [date, setDate] = useState(today);
  const [openId, setOpenId] = useState<string | null>(null);

  const range = getRange(view, date);
  const last = addDays(range.from, range.days - 1);
  const { data, isError, refetch } = useQuery(
    // Patients book and cancel all the time.
    trpc.visit.schedule.queryOptions(range, { staleTime: 0 }),
  );
  // Only to show the days off. The card below says when it can't be loaded.
  const schedule = useDoctorSchedule();
  const timeOff =
    schedule.data?.exceptions.filter(({ type }) => type === "TIME_OFF") ?? [];
  const open = data?.find(({ id }) => id === openId);

  const noon = (day: string) => fromCairoLocal(day, "12:00");
  const title = {
    day: () => formatDay(noon(date), locale),
    week: () => formatDayRange(noon(range.from), noon(last), locale),
    month: () => formatMonth(noon(date), locale),
  }[view]();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 aria-live="polite" className="text-4xl tracking-tight">
            {title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("view")} className="flex gap-2">
            {SCHEDULE_VIEWS.map((name) => (
              <Button
                key={name}
                variant="secondary"
                aria-pressed={view === name}
                onClick={() => setView(name)}
                className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
              >
                {t(`views.${name}`)}
              </Button>
            ))}
          </div>
          <Button asChild>
            <a href="#time-off">
              <Plus aria-hidden />
              {t("block")}
            </a>
          </Button>
        </div>
      </div>
      <Card className="gap-4 px-4 sm:px-5.5">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("before")}
            onClick={() => setDate(movePeriod(view, date, -1))}
          >
            <ChevronLeft aria-hidden className="rtl:rotate-180" />
          </Button>
          <Button
            variant="ghost"
            disabled={date === today}
            onClick={() => setDate(today)}
          >
            {t("today")}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("after")}
            onClick={() => setDate(movePeriod(view, date, 1))}
          >
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Button>
        </div>
        {data ? (
          <ScheduleCalendar
            view={view}
            date={date}
            first={range.from}
            last={last}
            visits={data}
            timeOff={timeOff}
            onOpen={setOpenId}
            onDay={(day) => {
              setDate(day);
              setView("day");
            }}
          />
        ) : (
          <CardPlaceholder
            rows={3}
            isError={isError}
            onRetry={() => void refetch()}
          />
        )}
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <HoursCard />
        <div id="time-off" className="scroll-mt-4">
          <ExceptionsCard />
        </div>
      </div>
      {open && <VisitDetails visit={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}
