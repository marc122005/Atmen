"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import {
  type CalendarEvent,
  EventRow,
} from "~/components/patient-calendar/event-row";
import { MonthGrid } from "~/components/schedule/month-grid";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDay, formatMonth } from "~/lib/format";
import { getRange, movePeriod } from "~/lib/schedule-range";
import { addDays, datesBetween, fromCairoLocal, toCairo } from "~/lib/time";
import { useTRPC } from "~/trpc/react";

const noon = (date: string) => fromCairoLocal(date, "12:00");
const dateOf = ({ startsAt }: CalendarEvent) => toCairo(startsAt).date;

/** A month with the patient's visits. Confirmed visits get here by themselves, and change when the visit does. */
export function CalendarScreen() {
  const t = useTranslations("patientCalendar");
  const tSchedule = useTranslations("schedule");
  const locale = useLocale();
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  /** A date in the month that is shown. */
  const [month, setMonth] = useState(today);
  /** Null for the whole month. */
  const [chosen, setChosen] = useState<string | null>(null);

  const range = getRange("month", month);
  const { data, isError, refetch } = useQuery(
    // The clinic may have changed a visit since.
    trpc.visit.calendar.queryOptions(range, { staleTime: 0 }),
  );
  const show = (date: string) => {
    setMonth(date);
    setChosen(null);
  };
  const days = datesBetween(range.from, addDays(range.from, range.days - 1));
  const monthName = formatMonth(noon(month), locale);
  const shown = data?.filter((event) =>
    chosen
      ? dateOf(event) === chosen
      : dateOf(event).slice(0, 7) === month.slice(0, 7),
  );

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
      {/* Little space at the sides, so a day is wide enough for a finger on a phone (UI-04). */}
      <Card className="min-w-0 gap-4 px-2 sm:px-5.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 sm:px-0">
          <h2 aria-live="polite" className="text-lg">
            {monthName}
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("before")}
              onClick={() => show(movePeriod("month", month, -1))}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <Button
              variant="ghost"
              disabled={month.slice(0, 7) === today.slice(0, 7)}
              onClick={() => show(today)}
            >
              {tSchedule("today")}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("after")}
              onClick={() => show(movePeriod("month", month, 1))}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
        <MonthGrid
          days={days.map((date) => ({
            date,
            count:
              data?.filter(
                (event) =>
                  event.status !== "CANCELLED" && dateOf(event) === date,
              ).length ?? 0,
          }))}
          month={month}
          chosen={chosen}
          onDay={(date) => {
            setMonth(date);
            setChosen(date === chosen ? null : date);
          }}
        />
      </Card>
      <SettingsCard
        title={chosen ? formatDay(noon(chosen), locale) : monthName}
        badge={
          chosen && (
            <Button variant="outline" onClick={() => setChosen(null)}>
              {t("wholeMonth")}
            </Button>
          )
        }
      >
        {!shown ? (
          <CardPlaceholder
            rows={3}
            isError={isError}
            onRetry={() => void refetch()}
          />
        ) : shown.length ? (
          <ul className="flex flex-col divide-y">
            {shown.map((event) => (
              <EventRow key={event.appointmentId} event={event} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            {t(chosen ? "emptyDay" : "emptyMonth")}
          </p>
        )}
      </SettingsCard>
    </div>
  );
}
