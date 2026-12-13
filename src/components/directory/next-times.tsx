import { Building2, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { formatDay, formatTime } from "~/lib/format";
import { toCairo } from "~/lib/time";
import type { VisitType } from "../../../generated/prisma/enums";

const MAX_DAYS = 3;
const MAX_TIMES = 6;

type Slot = { startsAt: string; visitType: VisitType; branchId: string | null };

/** The first free times of a doctor, by day. */
export function NextTimes({ slots }: { slots: Slot[] }) {
  const t = useTranslations("directory");
  const locale = useLocale();
  const days = new Map<string, Slot[]>();
  for (const slot of slots) {
    const { date } = toCairo(new Date(slot.startsAt));
    days.set(date, [...(days.get(date) ?? []), slot]);
  }
  if (!days.size)
    return <p className="text-muted-foreground">{t("times.none")}</p>;
  return (
    <div className="flex flex-col gap-4">
      {[...days].slice(0, MAX_DAYS).map(([date, times]) => (
        <section key={date} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">
            {formatDay(new Date(times[0]!.startsAt), locale)}
          </h3>
          <ul className="flex flex-wrap gap-2">
            {times
              .slice(0, MAX_TIMES)
              .map(({ startsAt, visitType, branchId }) => {
                const isVideo = visitType === "TELEHEALTH";
                const Icon = isVideo ? Video : Building2;
                return (
                  <li
                    key={`${startsAt}${visitType}${branchId}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border bg-secondary px-3.5 text-sm font-semibold text-secondary-foreground"
                  >
                    <Icon aria-hidden className="size-3.5" />
                    {formatTime(new Date(startsAt), locale)}
                    <span className="sr-only">
                      {t(isVideo ? "video" : "inClinic")}
                    </span>
                  </li>
                );
              })}
            {times.length > MAX_TIMES && (
              <li className="inline-flex min-h-9 items-center text-sm text-muted-foreground">
                {t("times.more", { count: times.length - MAX_TIMES })}
              </li>
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
