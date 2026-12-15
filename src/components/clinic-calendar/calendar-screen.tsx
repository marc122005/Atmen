"use client";

import { ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { BookSheet } from "~/components/clinic-calendar/book-sheet";
import {
  type CalendarDoctor,
  canCheckIn,
  type ClinicVisit,
  useClinicDay,
  useVisitStep,
} from "~/components/clinic-calendar/use-clinic-visits";
import { VisitSheet } from "~/components/clinic-calendar/visit-sheet";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { SubmitButton } from "~/components/forms/submit-button";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useVisitError } from "~/components/visits/use-visits";
import { formatDay, formatTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { addDays, fromCairoLocal, toCairo } from "~/lib/time";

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
  const tRequests = useTranslations("clinicRequests");
  const locale = useLocale();
  const step = useVisitStep();
  const getError = useVisitError();
  const today = toCairo(new Date()).date;
  const [date, setDate] = useState(today);
  const [openId, setOpenId] = useState<string | null>(null);
  const [isBooking, setIsBooking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { text, setText } = usePortalSearch();
  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const { data, isError, refetch } = useClinicDay(branchId, date);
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
      {step.error && <AuthAlert>{getError(step.error)}</AuthAlert>}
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
                step={step}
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-destructive-soft px-5 py-4 text-sm text-destructive">
          <p className="flex items-center gap-3">
            <Clock aria-hidden className="size-4 shrink-0" />
            {t("notConfirmed", { count: waiting })}
          </p>
          {all.some(({ isForClinic }) => isForClinic) && (
            <Button asChild variant="outline">
              <Link href={ROUTES.clinicRequests}>{tRequests("open")}</Link>
            </Button>
          )}
        </div>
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
  step,
  onOpen,
}: {
  doctor: CalendarDoctor;
  step: ReturnType<typeof useVisitStep>;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("clinicCalendar");
  const tRoom = useTranslations("clinicOverview.room");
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
        <div
          key={visit.id}
          className="flex flex-col rounded-md border bg-background hover:border-primary"
        >
          <button
            type="button"
            onClick={() => onOpen(visit.id)}
            className="flex min-h-11 w-full cursor-pointer flex-col gap-1 rounded-md px-3 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          {canCheckIn(visit) && (
            <SubmitButton
              type="button"
              variant="outline"
              size="default"
              className="mx-3 mb-3"
              aria-label={tRoom("checkInOne", { name: visit.patientName })}
              disabled={step.isPending}
              isSending={step.isSaving(visit.id, "CHECKED_IN")}
              onClick={() =>
                // The error is shown above the calendar.
                void step.save(visit, "CHECKED_IN").catch(() => null)
              }
            >
              {tRoom("checkIn")}
            </SubmitButton>
          )}
        </div>
      ))}
      {!visits.length && (
        <p className="text-sm text-muted-foreground">{t("emptyColumn")}</p>
      )}
    </li>
  );
}
