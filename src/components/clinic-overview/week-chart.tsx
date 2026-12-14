import { cn } from "cn";
import { useLocale } from "next-intl";

import { formatDayAndMonth } from "~/lib/format";
import { fromCairoLocal } from "~/lib/time";

/** How many visits each day of the week has. The numbers are there as text, so the bars are only looks. */
export function WeekChart({
  days,
  today,
}: {
  days: { date: string; count: number }[];
  today: string;
}) {
  const locale = useLocale();
  const most = Math.max(1, ...days.map(({ count }) => count));
  return (
    <ul className="flex items-end gap-2 sm:gap-4">
      {days.map(({ date, count }) => (
        <li
          key={date}
          aria-current={date === today ? "date" : undefined}
          className="flex min-w-0 flex-1 flex-col-reverse items-center gap-2 text-xs text-muted-foreground"
        >
          <span className={cn(date === today && "font-bold text-primary")}>
            {formatDayAndMonth(fromCairoLocal(date, "12:00"), locale)[0]}
          </span>
          <span
            aria-hidden
            className="flex h-32 w-full max-w-9 flex-col justify-end gap-1.5 text-center"
          >
            <span>{count}</span>
            <span
              className={cn(
                "min-h-1 shrink-0 rounded-t-md bg-mint",
                date === today && "bg-primary",
              )}
              // The number above needs the rest.
              style={{ height: `${(count / most) * 80}%` }}
            />
          </span>
          <span className="sr-only">{count}</span>
        </li>
      ))}
    </ul>
  );
}
