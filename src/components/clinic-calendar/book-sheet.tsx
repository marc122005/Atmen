"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { dateOf, TimePicker } from "~/components/booking/time-picker";
import { type Slot, useSlotTime } from "~/components/booking/use-slots";
import type { CalendarDoctor } from "~/components/clinic-calendar/use-clinic-visits";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  useRefreshVisits,
  useVisitError,
} from "~/components/visits/use-visits";
import { TEXT_DIRECTION } from "~/i18n/config";
import { formatPhone } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { toCairo } from "~/lib/time";
import { useTRPC } from "~/trpc/react";

const PEOPLE_SHOWN = 5;

type Person = { id: string; name: string };

/** A visit for someone the clinic has registered, in a free time of one of its doctors. */
export function BookSheet({
  branchId,
  date,
  doctors,
  onClose,
  onBooked,
}: {
  branchId: string;
  /** The first day to show. */
  date: string;
  doctors: CalendarDoctor[];
  onClose: () => void;
  onBooked: (message: string, date: string) => void;
}) {
  const t = useTranslations("clinicCalendar.book");
  const tRecords = useTranslations("records");
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const getTime = useSlotTime();
  const doctorFieldId = useId();
  const [person, setPerson] = useState<Person | null>(null);
  const [doctorId, setDoctorId] = useState(
    doctors.length === 1 ? doctors[0]!.doctorId : "",
  );
  const [weekStart, setWeekStart] = useState(date);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  // The same key only for the same visit: after a lost answer it isn't booked twice (API-07).
  const [attempt, setAttempt] = useState({ for: "", key: "" });
  const book = useMutation(
    trpc.clinicCalendar.book.mutationOptions({
      onError: () => setSlot(null),
      onSettled: refresh,
    }),
  );
  const { isPending } = book;

  const send = (person: Person, slot: Slot) => {
    const visit = {
      clinicPatientId: person.id,
      doctorId,
      branchId,
      startsAt: new Date(slot.startsAt),
    };
    const same = JSON.stringify(visit);
    const key = attempt.for === same ? attempt.key : crypto.randomUUID();
    setAttempt({ for: same, key });
    book.mutate(
      { ...visit, idempotencyKey: key },
      {
        onSuccess: () =>
          onBooked(
            t("done", { name: person.name, when: getTime(slot) }),
            dateOf(slot),
          ),
      },
    );
  };

  return (
    <RecordSheet
      title={t("title")}
      description={t("body")}
      onClose={() => !isPending && onClose()}
    >
      {person ? (
        <div className="flex items-center justify-between gap-3 rounded-md bg-sage px-4 py-2">
          <p className="min-w-0 font-bold break-words">
            <bdi>{person.name}</bdi>
          </p>
          <Button
            variant="ghost"
            disabled={isPending}
            onClick={() => setPerson(null)}
          >
            {t("change")}
          </Button>
        </div>
      ) : (
        <PersonPicker onChoose={setPerson} />
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor={doctorFieldId}>{t("doctor")}</Label>
        <Select
          dir={TEXT_DIRECTION[useLocale()]}
          value={doctorId}
          onValueChange={(next) => {
            setDoctorId(next);
            setDay(null);
            setSlot(null);
          }}
        >
          <SelectTrigger id={doctorFieldId} className="w-full">
            <SelectValue placeholder={t("chooseDoctor")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {doctors.map(({ doctorId, name }) => (
              <SelectItem key={doctorId} value={doctorId}>
                {tRecords("doctor", { name })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {doctorId && (
        <TimePicker
          doctorId={doctorId}
          place={branchId}
          today={toCairo(new Date()).date}
          weekStart={weekStart}
          day={day}
          slot={slot}
          onWeek={(start) => {
            setWeekStart(start);
            setDay(null);
            setSlot(null);
          }}
          onDay={(next) => {
            setDay(next);
            setSlot(null);
          }}
          onSlot={setSlot}
        />
      )}
      {slot && <p className="font-bold">{getTime(slot)}</p>}
      {book.isError && !slot && <AuthAlert>{getError(book.error)}</AuthAlert>}
      <SubmitButton
        type="button"
        isSending={isPending}
        disabled={isPending || !person || !slot}
        onClick={() => person && slot && send(person, slot)}
      >
        {t("confirm")}
      </SubmitButton>
    </RecordSheet>
  );
}

/** Finds someone by a part of their name, or their whole phone number. */
function PersonPicker({ onChoose }: { onChoose: (person: Person) => void }) {
  const t = useTranslations("clinicCalendar.book");
  const trpc = useTRPC();
  const id = useId();
  const [text, setText] = useState("");
  const search = useDelayed(text.trim());
  const { data, isError, refetch } = useQuery(
    trpc.clinicPatient.list.queryOptions({
      search: search || undefined,
      limit: PEOPLE_SHOWN,
    }),
  );
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{t("person")}</Label>
      <Input
        id={id}
        type="search"
        autoComplete="off"
        maxLength={100}
        value={text}
        placeholder={t("personHint")}
        onChange={({ target }) => setText(target.value)}
      />
      {!data ? (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.items.length ? (
        <ul className="divide-y rounded-md border">
          {data.items.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                onClick={() => onChoose(person)}
                className="flex min-h-11 w-full cursor-pointer flex-wrap items-center justify-between gap-x-3 px-4 py-2 text-start text-sm outline-none hover:bg-sage/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <bdi className="font-semibold break-words">{person.name}</bdi>
                {person.phone && (
                  <bdi dir="ltr" className="text-muted-foreground">
                    {formatPhone(person.phone)}
                  </bdi>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("nobody")}</p>
      )}
      <Button asChild variant="link" className="self-start px-0">
        <Link href={PORTALS.clinic.patients}>{t("register")}</Link>
      </Button>
    </div>
  );
}
