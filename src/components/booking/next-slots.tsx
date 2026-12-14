import { useLocale, useTranslations } from "next-intl";

import {
  type BookableDoctor,
  type Slot,
  useSlots,
} from "~/components/booking/use-slots";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { formatShortDayTime } from "~/lib/format";
import { toCairo } from "~/lib/time";

const SHOWN = 3;

/** The first free times of a doctor, to choose with one tap. */
export function NextSlots({
  doctor,
  onChoose,
}: {
  doctor: BookableDoctor;
  /** Null to see all the times first. */
  onChoose: (slot: Slot | null) => void;
}) {
  const t = useTranslations("booking");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const { data, isError } = useSlots(doctor.id, toCairo(new Date()).date);
  const name = tRecords("doctor", { name: doctor.name });
  return (
    <div className="flex flex-col gap-4">
      {data ? (
        data.length ? (
          <div
            role="group"
            aria-label={t("nextTimes")}
            className="flex flex-wrap gap-2"
          >
            {data.slice(0, SHOWN).map((slot) => (
              <Button
                key={`${slot.startsAt}${slot.branchId}`}
                variant="secondary"
                aria-label={t("bookAt", {
                  name,
                  when: formatShortDayTime(new Date(slot.startsAt), locale),
                })}
                onClick={() => onChoose(slot)}
              >
                {formatShortDayTime(new Date(slot.startsAt), locale)}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noTimes")}</p>
        )
      ) : (
        // The next step shows the error, and a way to try again.
        !isError && <Skeleton className="h-11 w-full" />
      )}
      <Button
        variant="outline"
        className="self-start"
        aria-label={t("chooseOne", { name })}
        onClick={() => onChoose(null)}
      >
        {t("choose")}
      </Button>
    </div>
  );
}
