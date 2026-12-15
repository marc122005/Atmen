import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";

import { formatDay, formatDayAndMonth } from "~/lib/format";
import { fromCairoLocal, toCairo } from "~/lib/time";

const noon = (date: string) => fromCairoLocal(date, "12:00");

/** Full weeks around one month, with how many visits each day has. Dates are Cairo's (TIME-06). */
export function MonthGrid({
  days,
  month,
  chosen,
  onDay,
}: {
  days: { date: string; count: number; isOff?: boolean }[];
  /** Any date in it. Days of other months are less clear. */
  month: string;
  /** For a page that shows more about one of the days. */
  chosen?: string | null;
  onDay: (date: string) => void;
}) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const today = toCairo(new Date()).date;
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="grid grid-cols-7 gap-0.5 sm:gap-2">
        {days.slice(0, 7).map(({ date }) => (
          <span
            key={date}
            className="truncate text-center text-xs text-muted-foreground"
          >
            {formatDayAndMonth(noon(date), locale)[0]}
          </span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-0.5 sm:gap-2">
        {days.map(({ date, count, isOff }) => {
          const isToday = date === today;
          const isOther = date.slice(0, 7) !== month.slice(0, 7);
          return (
            <li key={date} className="min-w-0">
              <button
                type="button"
                aria-label={`${formatDay(noon(date), locale)}, ${t("count", { count })}`}
                aria-current={isToday ? "date" : undefined}
                aria-pressed={
                  chosen === undefined ? undefined : chosen === date
                }
                onClick={() => onDay(date)}
                className={cn(
                  "flex h-full min-h-16 w-full flex-col items-center gap-1 rounded-md border p-1.5 outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-sage lg:min-h-24 lg:items-start lg:p-2.5",
                  isToday && "border-primary",
                  isOff && "bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "text-sm font-bold",
                    isOther && "font-normal text-muted-foreground",
                    isToday && "text-primary",
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                {count > 0 && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-primary">
                    <span className="lg:hidden">{count}</span>
                    <span className="hidden lg:inline">
                      {t("count", { count })}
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
