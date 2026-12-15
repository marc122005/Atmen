"use client";

import { CalendarPlus, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { createCalendarFile } from "~/lib/calendar";
import { downloadFile } from "~/lib/download";
import { formatDay, formatMoney, formatTime } from "~/lib/format";
import { minutesBetween } from "~/lib/time";
import type { RouterOutputs } from "~/trpc/react";

export type CalendarEvent = RouterOutputs["visit"]["calendar"][number];

const LOOK = {
  CONFIRMED: "default",
  TENTATIVE: "warning",
  CANCELLED: "secondary",
} as const satisfies Record<CalendarEvent["status"], string>;

/** One visit in the calendar, with everything to find it and be on time. */
export function EventRow({ event }: { event: CalendarEvent }) {
  const t = useTranslations("patientCalendar");
  const tVisits = useTranslations("visits");
  const tRecords = useTranslations("records");
  const tDone = useTranslations("booking.done");
  const locale = useLocale();
  const getName = useLocalName();
  const { status, startsAt, endsAt, clinic, branch, specialty } = event;
  const doctor = tRecords("doctor", { name: event.doctorName });
  const isVideo = event.visitType === "TELEHEALTH";
  const address = branch && [branch.addressLine, getName(branch.area)];
  const place = [clinic && getName(clinic), ...(address ?? [])]
    .filter(Boolean)
    .join(locale === "ar" ? "، " : ", ");
  const facts = [
    [t("clinic"), clinic && getName(clinic)],
    [t("address"), address?.join(locale === "ar" ? "، " : ", ")],
    [t("type"), tVisits(isVideo ? "video" : "inClinic")],
    [
      t("fee"),
      event.feePiasters !== null && formatMoney(event.feePiasters, locale),
    ],
    [t("reason"), event.reason],
  ] as const;
  const save = () =>
    downloadFile(
      createCalendarFile({
        id: event.appointmentId,
        title: tDone("event", { name: doctor }),
        startsAt,
        minutes: minutesBetween(startsAt, endsAt),
        place: place || tVisits("video"),
        now: new Date(),
      }),
      { type: "text/calendar", kind: "visit", extension: "ics" },
    );

  return (
    <li
      aria-label={doctor}
      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-primary">
            {formatDay(startsAt, locale)} · {formatTime(startsAt, locale)}
          </p>
          <p className="font-bold break-words">
            <bdi>{doctor}</bdi>
            {specialty && ` · ${getName(specialty)}`}
          </p>
          {event.patientName && (
            <p className="text-[0.8125rem] break-words text-muted-foreground">
              {tVisits("for", { name: event.patientName })}
            </p>
          )}
        </div>
        <Badge variant={LOOK[status]}>
          {status === "CONFIRMED" && <Check aria-hidden />}
          {t(`status.${status}`)}
        </Badge>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {facts.map(
          ([name, value]) =>
            value && (
              <div key={name} className="contents">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="min-w-0 break-words">
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ),
        )}
      </dl>
      {status === "CONFIRMED" && endsAt > new Date() && (
        <Button variant="outline" className="self-start" onClick={save}>
          <CalendarPlus aria-hidden />
          {t("save")}
        </Button>
      )}
    </li>
  );
}
