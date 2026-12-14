"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { ArrowLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import type { Booked } from "~/components/booking/booked-card";
import { dateOf, TimePicker } from "~/components/booking/time-picker";
import {
  type BookableDoctor,
  getFee,
  placeOf,
  type Slot,
  usePlaceName,
  useSlotTime,
  VIDEO,
} from "~/components/booking/use-slots";
import { VerifiedBadge } from "~/components/directory/doctor-facts";
import { FormField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { SettingsCard } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { formatMoney } from "~/lib/format";
import { toCairo } from "~/lib/time";
import { bookingSchema } from "~/schemas/booking";
import { useTRPC } from "~/trpc/react";

const formSchema = z.object({
  place: z.string(),
  patientId: z.uuid().optional(),
  reason: bookingSchema.shape.reason,
});

/** Someone else has that time now (TIME-04). */
const isTaken = (error: unknown) =>
  error instanceof TRPCClientError && error.message === "SLOT_TAKEN";

export function BookVisit({
  doctor,
  firstSlot,
  onBack,
  onBooked,
}: {
  doctor: BookableDoctor;
  firstSlot: Slot | null;
  onBack: () => void;
  onBooked: (booked: Booked) => void;
}) {
  const t = useTranslations("booking");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const getPlace = usePlaceName(doctor);
  const getTime = useSlotTime();
  const people = useQuery(trpc.booking.people.queryOptions());
  const book = useMutation(trpc.booking.book.mutationOptions());

  const today = toCairo(new Date()).date;
  const [weekStart, setWeekStart] = useState(today);
  const [slot, setSlot] = useState(firstSlot);
  const [day, setDay] = useState(firstSlot && dateOf(firstSlot));
  // The same for every try of one visit, and a new one when anything about it changes (API-07).
  const [attempt, setAttempt] = useState({ for: "", key: "" });

  const places = [
    ...doctor.places.map(({ id }) => id),
    ...(doctor.feeTelehealthPiasters === null ? [] : [VIDEO]),
  ];
  const { control, handleSubmit, formState, setError } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: {
      place: firstSlot ? placeOf(firstSlot) : (places[0] ?? VIDEO),
      patientId: undefined,
      reason: "",
    },
  });
  const place = useWatch({ control, name: "place" });
  // A time in another place isn't what they see any more.
  const chosen = slot && placeOf(slot) === place ? slot : null;
  const fee = getFee(doctor, place);
  const hasRelatives = (people.data?.length ?? 0) > 1;

  const submit = handleSubmit(async ({ patientId, reason }) => {
    if (!chosen) return;
    // Never a guess: a visit for the wrong person ends up in the wrong file.
    if (hasRelatives && !patientId) {
      setError("patientId", { type: "required" }, { shouldFocus: true });
      return;
    }
    const visit = {
      patientId,
      reason,
      doctorId: doctor.id,
      startsAt: new Date(chosen.startsAt),
      visitType: chosen.visitType,
      branchId: chosen.branchId,
    };
    const same = JSON.stringify(visit);
    const key = attempt.for === same ? attempt.key : crypto.randomUUID();
    setAttempt({ for: same, key });
    const refresh = () =>
      queryClient.invalidateQueries({
        queryKey: trpc.directory.slots.pathKey(),
      });
    try {
      const result = await book.mutateAsync({ ...visit, idempotencyKey: key });
      void refresh();
      onBooked({ doctor, slot: chosen, visit: result });
    } catch (error) {
      // Shown below, from `book.error`.
      if (!isTaken(error)) return;
      setSlot(null);
      await refresh();
    }
  });

  return (
    <div className="flex flex-col gap-5">
      <Button variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden className="rtl:rotate-180" />
        {t("back")}
      </Button>
      <form
        noValidate
        onSubmit={submit}
        className="grid items-start gap-5 lg:grid-cols-[1.66fr_1fr]"
      >
        <SettingsCard
          title={tRecords("doctor", { name: doctor.name })}
          badge={<VerifiedBadge />}
        >
          {places.length > 1 && (
            <SelectField
              control={control}
              name="place"
              label={t("where")}
              error={t("whereError")}
              choices={places.map((key) => [key, getPlace(key)] as const)}
            />
          )}
          <TimePicker
            doctorId={doctor.id}
            place={place}
            today={today}
            weekStart={weekStart}
            day={day}
            slot={chosen}
            onWeek={(start) => {
              setWeekStart(start);
              setDay(null);
            }}
            onDay={setDay}
            onSlot={(next) => {
              book.reset();
              setSlot(next);
            }}
          />
          {hasRelatives && people.data && (
            <SelectField
              control={control}
              name="patientId"
              label={t("person")}
              error={t("personError")}
              choices={people.data.map(
                ({ patientId, name }) => [patientId, name] as const,
              )}
            />
          )}
          <FormField
            control={control}
            name="reason"
            label={t("reason")}
            error={t("reasonError")}
          >
            {({ field, a11y }) => (
              <Textarea
                {...field}
                {...a11y}
                placeholder={t("reasonHint")}
                value={field.value ?? ""}
              />
            )}
          </FormField>
        </SettingsCard>
        <SettingsCard title={t("summary")}>
          {chosen ? (
            <div className="flex flex-col gap-1.5">
              <p className="font-bold">{getTime(chosen)}</p>
              <p className="text-sm break-words text-muted-foreground">
                {getPlace(place)} · {t("minutes", { count: chosen.minutes })}
              </p>
              <p className="flex justify-between gap-4 pt-2">
                <span className="text-muted-foreground">{t("fee")}</span>
                <span className="font-bold text-primary">
                  {fee === null ? t("noFee") : formatMoney(fee, locale)}
                </span>
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">{t("summaryEmpty")}</p>
          )}
          {book.isError && (
            <AuthAlert>
              {t(
                isTaken(book.error)
                  ? "taken"
                  : book.error.message === "BOOKINGS_PAUSED"
                    ? "paused"
                    : "failed",
              )}
            </AuthAlert>
          )}
          {people.isError && (
            <div className="flex flex-col items-start gap-3">
              <AuthAlert>{t("peopleFailed")}</AuthAlert>
              <Button
                type="button"
                variant="outline"
                onClick={() => void people.refetch()}
              >
                {t("retry")}
              </Button>
            </div>
          )}
          <SubmitButton
            size="default"
            isSending={formState.isSubmitting}
            disabled={formState.isSubmitting || !chosen || !people.data}
          >
            {t("confirm")}
          </SubmitButton>
        </SettingsCard>
      </form>
    </div>
  );
}
