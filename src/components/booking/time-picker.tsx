import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  placeOf,
  type Slot,
  useSlots,
  WEEK_DAYS,
} from "~/components/booking/use-slots";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { BOOKING_DAYS_AHEAD } from "~/lib/constants";
import { formatDayAndMonth, formatTime } from "~/lib/format";
import { addDays, datesBetween, fromCairoLocal, toCairo } from "~/lib/time";

export const dateOf = ({ startsAt }: Slot) => toCairo(new Date(startsAt)).date;

/** The times of one week. The doctor's clock is Cairo's, wherever the patient is. */
export function TimePicker({
  doctorId,
  place,
  today,
  weekStart,
  day,
  slot,
  onWeek,
  onDay,
  onSlot,
}: {
  doctorId: string;
  place: string;
  today: string;
  weekStart: string;
  /** Null for the first day with free times. */
  day: string | null;
  slot: Slot | null;
  onWeek: (start: string) => void;
  onDay: (day: string) => void;
  onSlot: (slot: Slot) => void;
}) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const { data, isError, refetch } = useSlots(doctorId, weekStart);
  const slots = data?.filter((item) => placeOf(item) === place);
  const shownDay = day ?? (slots?.[0] && dateOf(slots[0]));
  const times = slots?.filter((item) => dateOf(item) === shownDay) ?? [];
  const nextWeek = addDays(weekStart, WEEK_DAYS);
  return (
    <>
      <div
        role="group"
        aria-label={t("days")}
        className="flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <p aria-hidden className="text-sm font-semibold">
            {t("days")}
          </p>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("earlier")}
              disabled={weekStart <= today}
              onClick={() => onWeek(addDays(weekStart, -WEEK_DAYS))}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("later")}
              disabled={nextWeek > addDays(today, BOOKING_DAYS_AHEAD)}
              onClick={() => onWeek(nextWeek)}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {datesBetween(weekStart, addDays(nextWeek, -1)).map((date) => (
            <Button
              key={date}
              type="button"
              variant="outline"
              aria-pressed={date === shownDay}
              disabled={!slots?.some((item) => dateOf(item) === date)}
              onClick={() => onDay(date)}
              className="h-auto min-h-14 flex-col gap-0 rounded-lg px-1 py-2 whitespace-normal aria-pressed:border-primary aria-pressed:bg-sage aria-pressed:text-primary"
            >
              {formatDayAndMonth(fromCairoLocal(date, "12:00"), locale).map(
                (part) => (
                  <span key={part}>{part}</span>
                ),
              )}
            </Button>
          ))}
        </div>
      </div>
      {slots ? (
        times.length ? (
          <div
            role="group"
            aria-label={t("times")}
            className="flex flex-col gap-2.5"
          >
            <p aria-hidden className="text-sm font-semibold">
              {t("times")}
            </p>
            <div className="flex flex-wrap gap-2">
              {times.map((item) => (
                <Button
                  key={item.startsAt}
                  type="button"
                  variant="outline"
                  aria-pressed={item.startsAt === slot?.startsAt}
                  onClick={() => onSlot(item)}
                  className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {formatTime(new Date(item.startsAt), locale)}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {t(slots.length ? "pickDay" : "noTimesWeek")}
          </p>
        )
      ) : isError ? (
        <div className="flex flex-col items-start gap-3">
          <AuthAlert>{t("loadFailed")}</AuthAlert>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
          >
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-11" />
        </div>
      )}
    </>
  );
}
