"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { BookSheet } from "~/components/clinic-calendar/book-sheet";
import { VisitSheet } from "~/components/clinic-calendar/visit-sheet";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDay, formatTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { addDays, fromCairoLocal, toCairo } from "~/lib/time";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type CalendarDoctor = RouterOutputs["clinicCalendar"]["day"][number];
export type ClinicVisit = CalendarDoctor["visits"][number];

export const STATUS_LOOK = {
  REQUESTED: "destructive",
  CONFIRMED: "secondary",
  CHECKED_IN: "warning",
  IN_PROGRESS: "default",
  COMPLETED: "secondary",
  CANCELLED: "secondary",
  DECLINED: "secondary",
  NO_SHOW: "destructive",
} as const satisfies Record<ClinicVisit["status"], string>;

/** One day of a branch, with a column for each doctor. */
export function CalendarScreen({ branchId }: { branchId: string }) {
  const t = useTranslations("clinicCalendar");
  const tPages = useTranslations("portals.clinic");
  const tSchedule = useTranslations("schedule");
  const locale = useLocale();
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  const [date, setDate] = useState(today);
  const [openId, setOpenId] = useState<string | null>(null);
  const [isBooking, setIsBooking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { text, setText } = usePortalSearch();
  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const { data, isError, refetch } = useQuery(
    // Patients and doctors change the day too.
    trpc.clinicCalendar.day.queryOptions({ branchId, date }, { staleTime: 0 }),
  );
  const search = text.trim().toLocaleLowerCase();
  const doctors = data?.map((doctor) => ({
    ...doctor,
    visits: doctor.visits.filter(({ patientName }) =>
      patientName.toLocaleLowerCase().includes(search),
    ),
  }));
  const all = data?.flatMap(({ visits }) => visits) ?? [];
  const waiting = all.filter(({ status }) => status === "REQUESTED").length;
  const opened = data?.find(({ visits }) =>
    visits.some(({ id }) => id === openId),
  );
  const openedVisit = opened?.visits.find(({ id }) => id === openId);
  const show = (next: string) => {
    setDate(next);
    setMessage(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("calendar")}
          </p>
          <h1 aria-live="polite" className="text-4xl tracking-tight">
            {formatDay(fromCairoLocal(date, "12:00"), locale)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("before")}
            onClick={() => show(addDays(date, -1))}
          >
            <ChevronLeft aria-hidden className="rtl:rotate-180" />
          </Button>
          <Button
            variant="ghost"
            disabled={date === today}
            onClick={() => show(today)}
          >
            {tSchedule("today")}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("after")}
            onClick={() => show(addDays(date, 1))}
          >
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Button>
          <Button
            disabled={!data?.some(({ canBook }) => canBook)}
            onClick={() => {
              setMessage(null);
              setIsBooking(true);
            }}
          >
            <Plus aria-hidden />
            {t("new")}
          </Button>
        </div>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="clinic" className="sm:hidden" />
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <Card className="px-4 sm:px-5.5">
        {!doctors ? (
          <CardPlaceholder
            rows={4}
            isError={isError}
            onRetry={() => void refetch()}
          />
        ) : doctors.length ? (
          <ul className="grid gap-x-4 gap-y-6 sm:auto-cols-[minmax(13rem,1fr)] sm:grid-flow-col sm:overflow-x-auto sm:pb-1">
            {doctors.map((doctor) => (
              <DoctorColumn
                key={doctor.doctorId}
                doctor={doctor}
                onOpen={(id) => {
                  setMessage(null);
                  setOpenId(id);
                }}
              />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="text-muted-foreground">{t("noDoctors")}</p>
            <Button asChild variant="outline">
              <Link href={PORTALS.clinic.doctors}>{tPages("doctors")}</Link>
            </Button>
          </div>
        )}
      </Card>
      {waiting > 0 && (
        <p className="flex items-center gap-3 rounded-lg bg-destructive-soft px-5 py-4 text-sm text-destructive">
          <Clock aria-hidden className="size-4 shrink-0" />
          {t("notConfirmed", { count: waiting })}
        </p>
      )}
      {opened && openedVisit && (
        <VisitSheet
          doctorName={opened.name}
          visit={openedVisit}
          onClose={() => setOpenId(null)}
          onDone={(text) => {
            setOpenId(null);
            setMessage(text);
          }}
        />
      )}
      {isBooking && data && (
        <BookSheet
          branchId={branchId}
          date={date < today ? today : date}
          doctors={data.filter(({ canBook }) => canBook)}
          onClose={() => setIsBooking(false)}
          onBooked={(text, day) => {
            setIsBooking(false);
            setDate(day);
            setMessage(text);
          }}
        />
      )}
    </div>
  );
}

function DoctorColumn({
  doctor: { name, specialty, room, visits },
  onOpen,
}: {
  doctor: CalendarDoctor;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("clinicCalendar");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const getName = useLocalName();
  const details = [specialty && getName(specialty), room].filter(Boolean);
  return (
    <li className="flex min-w-0 flex-col gap-2.5">
      <div className="border-b-2 pb-2">
        <h2 className="text-base break-words">
          {tRecords("doctor", { name })}
        </h2>
        <p className="min-h-5 text-sm break-words text-muted-foreground">
          {details.join(" · ")}
        </p>
      </div>
      {visits.map((visit) => (
        <button
          key={visit.id}
          type="button"
          onClick={() => onOpen(visit.id)}
          className="flex min-h-11 w-full cursor-pointer flex-col gap-1 rounded-md border bg-background px-3 py-2.5 text-start outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex w-full flex-wrap items-center justify-between gap-1.5">
            <span className="text-sm font-bold text-primary">
              {formatTime(visit.startsAt, locale)}
            </span>
            <Badge variant={STATUS_LOOK[visit.status]}>
              {t(`status.${visit.status}`)}
            </Badge>
          </span>
          <span className="w-full text-[0.9375rem] font-semibold break-words">
            <bdi>{visit.patientName}</bdi>
          </span>
        </button>
      ))}
      {!visits.length && (
        <p className="text-sm text-muted-foreground">{t("emptyColumn")}</p>
      )}
    </li>
  );
}
