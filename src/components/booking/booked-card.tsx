import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import {
  type BookableDoctor,
  placeOf,
  type Slot,
  usePlaceName,
  useSlotTime,
} from "~/components/booking/use-slots";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { createCalendarFile } from "~/lib/calendar";
import { downloadFile } from "~/lib/download";
import { formatMoney } from "~/lib/format";
import { ROUTES } from "~/lib/routes";
import type { RouterOutputs } from "~/trpc/react";

export type Booked = {
  doctor: BookableDoctor;
  slot: Slot;
  visit: RouterOutputs["booking"]["book"];
};

export function BookedCard({
  booked: { doctor, slot, visit },
  onAnother,
}: {
  booked: Booked;
  onAnother: () => void;
}) {
  const t = useTranslations("booking");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const getTime = useSlotTime();
  const getPlace = usePlaceName(doctor);
  const heading = useRef<HTMLHeadingElement>(null);
  // The form is gone, so a screen reader needs to hear what happened.
  useEffect(() => heading.current?.focus(), []);

  const isConfirmed = visit.status === "CONFIRMED";
  const name = tRecords("doctor", { name: doctor.name });
  const place = getPlace(placeOf(slot));
  const saveToCalendar = () =>
    downloadFile(
      createCalendarFile({
        id: visit.id,
        title: t("done.event", { name }),
        startsAt: new Date(slot.startsAt),
        minutes: slot.minutes,
        place,
        now: new Date(),
      }),
      { type: "text/calendar", kind: "visit", extension: "ics" },
    );
  return (
    <Card className="gap-5 border-t-4 border-t-primary px-5.5 py-6 sm:flex-row sm:items-center">
      <span
        aria-hidden
        className="grid size-12 shrink-0 place-items-center rounded-full bg-sage text-primary"
      >
        <CalendarCheck className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-lg break-words outline-none"
        >
          {t(`done.${isConfirmed ? "CONFIRMED" : "REQUESTED"}`, { name })}
          {" · "}
          {getTime(slot)}
        </h2>
        <p className="text-sm break-words text-muted-foreground">
          {place}
          {visit.feePiasters !== null &&
            ` · ${formatMoney(visit.feePiasters, locale)}`}
        </p>
        <p className="text-sm text-muted-foreground">
          {t(isConfirmed ? "done.confirmedBody" : "done.requestedBody")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="outline" onClick={onAnother}>
          {t("done.another")}
        </Button>
        <Button asChild variant="outline">
          <Link href={ROUTES.visits}>{t("done.visits")}</Link>
        </Button>
        <Button onClick={saveToCalendar}>{t("done.calendar")}</Button>
      </div>
    </Card>
  );
}
