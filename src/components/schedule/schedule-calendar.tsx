"use client";

import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";

import {
  type DoctorVisit,
  VisitList,
} from "~/components/schedule/doctor-visit";
import { formatDay, formatDayAndMonth, formatTime } from "~/lib/format";
import type { ScheduleView } from "~/lib/schedule-range";
import { datesBetween, endOfHours, fromCairoLocal, toCairo } from "~/lib/time";

type Period = { startsAt: Date; endsAt: Date };

type Props = {
  view: ScheduleView;
  /** The date the doctor is looking at. */
  date: string;
  first: string;
  last: string;
  visits: DoctorVisit[];
  timeOff: Period[];
  onOpen: (id: string) => void;
  onDay: (date: string) => void;
};

const noon = (date: string) => fromCairoLocal(date, "12:00");

/** Loaded on its own, because it is heavy (PERF-06). All dates and times are Cairo's (TIME-06). */
export default function ScheduleCalendar(props: Props) {
  const { view, first, last, visits } = props;
  const today = toCairo(new Date()).date;
  const days = datesBetween(first, last).map((date) => ({
    date,
    isToday: date === today,
    visits: visits.filter(({ startsAt }) => toCairo(startsAt).date === date),
  }));
  if (view === "month") return <Month {...props} days={days} />;
  if (view === "week") return <Week {...props} days={days} />;
  return <Day {...props} day={days[0]!} />;
}

type CalendarDay = { date: string; isToday: boolean; visits: DoctorVisit[] };

function Day({ day, timeOff, onOpen }: Props & { day: CalendarDay }) {
  const t = useTranslations("schedule");
  return (
    <div className="flex flex-col gap-3">
      <TimeOff date={day.date} timeOff={timeOff} />
      {day.visits.length ? (
        <VisitList visits={day.visits} onOpen={onOpen} />
      ) : (
        <p className="text-muted-foreground">{t("emptyDay")}</p>
      )}
    </div>
  );
}

function Week({ days, timeOff, onOpen }: Props & { days: CalendarDay[] }) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  return (
    <ul className="grid gap-4 lg:grid-cols-7 lg:gap-2.5">
      {days.map(({ date, isToday, visits }) => (
        <li key={date} className="flex min-w-0 flex-col gap-2">
          <h2
            aria-current={isToday ? "date" : undefined}
            className={cn(
              "border-b-2 pb-1.5 text-sm",
              isToday && "border-primary text-primary",
            )}
          >
            {formatDayAndMonth(noon(date), locale).join(" ")}
          </h2>
          <TimeOff date={date} timeOff={timeOff} />
          {visits.map((visit) => (
            <button
              key={visit.id}
              type="button"
              onClick={() => onOpen(visit.id)}
              className={cn(
                "flex min-h-11 min-w-0 flex-col rounded-md border border-transparent bg-accent px-3 py-2 text-start outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
                visit.visitType === "TELEHEALTH" && "bg-sage/60",
                visit.status === "REQUESTED" &&
                  "border-dashed border-primary bg-transparent",
                visit.urgency === "URGENT" && "bg-destructive-soft",
              )}
            >
              <span
                className={cn(
                  "text-sm font-bold text-primary",
                  visit.urgency === "URGENT" && "text-destructive",
                )}
              >
                {formatTime(visit.startsAt, locale)}
              </span>
              <span className="w-full truncate text-sm">
                {visit.patientName}
              </span>
              <span className="text-xs text-muted-foreground">
                {visit.status === "CONFIRMED"
                  ? t(`types.${visit.visitType}`)
                  : t(`status.${visit.status}`)}
              </span>
            </button>
          ))}
          {!visits.length && (
            <p className="text-xs text-muted-foreground lg:sr-only">
              {t("emptyDay")}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Month({
  days,
  date,
  timeOff,
  onDay,
}: Props & { days: CalendarDay[] }) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="grid grid-cols-7 gap-1 sm:gap-2">
        {days.slice(0, 7).map((day) => (
          <span
            key={day.date}
            className="truncate text-center text-xs text-muted-foreground"
          >
            {formatDayAndMonth(noon(day.date), locale)[0]}
          </span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-1 sm:gap-2">
        {days.map((day) => {
          const isOther = day.date.slice(0, 7) !== date.slice(0, 7);
          return (
            <li key={day.date} className="min-w-0">
              <button
                type="button"
                aria-label={`${formatDay(noon(day.date), locale)}, ${t("count", { count: day.visits.length })}`}
                aria-current={day.isToday ? "date" : undefined}
                onClick={() => onDay(day.date)}
                className={cn(
                  "flex h-full min-h-16 w-full flex-col items-center gap-1 rounded-md border p-1.5 outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring lg:min-h-24 lg:items-start lg:p-2.5",
                  day.isToday && "border-primary",
                  getTimeOff(day.date, timeOff).length > 0 && "bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "text-sm font-bold",
                    isOther && "font-normal text-muted-foreground",
                    day.isToday && "text-primary",
                  )}
                >
                  {Number(day.date.slice(8))}
                </span>
                {day.visits.length > 0 && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-primary">
                    <span className="lg:hidden">{day.visits.length}</span>
                    <span className="hidden lg:inline">
                      {t("count", { count: day.visits.length })}
                    </span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The parts of a day that are off, cut to that day. */
function getTimeOff(date: string, timeOff: Period[]) {
  const start = fromCairoLocal(date, "00:00");
  const end = endOfHours(date, "24:00");
  return timeOff
    .filter((period) => period.startsAt < end && period.endsAt > start)
    .map(({ startsAt, endsAt }) => ({
      startsAt,
      endsAt,
      isAllDay: startsAt <= start && endsAt >= end,
    }));
}

function TimeOff({ date, timeOff }: { date: string; timeOff: Period[] }) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  return getTimeOff(date, timeOff).map(({ startsAt, endsAt, isAllDay }) => (
    <p
      key={startsAt.getTime()}
      className="rounded-md bg-secondary px-3 py-2 text-center text-sm text-secondary-foreground"
    >
      {isAllDay
        ? t("dayOff")
        : t("off", {
            from: formatTime(startsAt, locale),
            to: formatTime(endsAt, locale),
          })}
    </p>
  ));
}
