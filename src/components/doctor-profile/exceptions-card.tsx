"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type DoctorProfile,
  type DoctorSchedule,
  useDoctorProfile,
  useDoctorSchedule,
  usePlaceChoices,
} from "~/components/doctor-profile/use-doctor";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatDate, formatTime } from "~/lib/format";
import { minutesAfter, toCairo } from "~/lib/time";
import {
  daysOffSchema,
  extraHoursSchema,
  type ScheduleException,
} from "~/schemas/doctor";
import { useTRPC } from "~/trpc/react";

type Exception = DoctorSchedule["exceptions"][number];

/** What is different from the usual week: holidays and extra hours. */
export function ExceptionsCard() {
  const t = useTranslations("doctorProfile.exceptions");
  const trpc = useTRPC();
  const profile = useDoctorProfile();
  const { data, isError, refetch, reload } = useDoctorSchedule();
  const [adding, setAdding] = useState<ScheduleException["type"] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const remove = useMutation(
    trpc.doctor.removeException.mutationOptions({
      onMutate: () => setDone(null),
      onSuccess: async () => {
        await reload();
        setDone(t("removed"));
      },
    }),
  );
  const canWork =
    profile.data &&
    (profile.data.feeTelehealthPiasters !== null ||
      profile.data.workplaces.some(({ branches }) => branches.length));
  const start = (type: ScheduleException["type"]) => {
    setDone(null);
    setAdding(type);
  };
  const finish = async (bookedCount: number) => {
    await reload();
    setAdding(null);
    setDone(bookedCount ? t("booked", { count: bookedCount }) : t("saved"));
  };

  return (
    <SettingsCard title={t("title")}>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {remove.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      {!data ? (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.exceptions.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {data.exceptions.map((exception) => (
            <ExceptionRow
              key={exception.id}
              exception={exception}
              isSending={remove.isPending}
              onRemove={() => remove.mutate({ exceptionId: exception.id })}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="outline"
          disabled={!data}
          onClick={() => start("TIME_OFF")}
        >
          <Plus aria-hidden />
          {t("addOff")}
        </Button>
        <Button
          variant="outline"
          disabled={!data || !canWork}
          onClick={() => start("EXTRA_HOURS")}
        >
          <Plus aria-hidden />
          {t("addExtra")}
        </Button>
      </div>
      {adding === "TIME_OFF" && (
        <AddDaysOff onClose={() => setAdding(null)} onAdded={finish} />
      )}
      {adding === "EXTRA_HOURS" && profile.data && (
        <AddExtraHours
          profile={profile.data}
          onClose={() => setAdding(null)}
          onAdded={finish}
        />
      )}
    </SettingsCard>
  );
}

function ExceptionRow({
  exception: { type, startsAt, endsAt, reason },
  isSending,
  onRemove,
}: {
  exception: Exception;
  isSending: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations("doctorProfile.exceptions");
  const locale = useLocale();
  const isOff = type === "TIME_OFF";
  const first = formatDate(startsAt, locale);
  // It ends at midnight, which is already the next day.
  const last = formatDate(minutesAfter(endsAt, -1), locale);
  const when = isOff
    ? first === last
      ? first
      : t("range", { from: first, to: last })
    : `${first} · ${t("range", {
        from: formatTime(startsAt, locale),
        to: formatTime(endsAt, locale),
      })}`;
  return (
    <li className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-bold">{when}</p>
        <p className="text-[0.8125rem] break-words text-muted-foreground">
          {t(isOff ? "off" : "extra")}
          {reason && (
            <>
              {" · "}
              <bdi>{reason}</bdi>
            </>
          )}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        disabled={isSending}
        aria-label={t("remove", { what: when })}
        onClick={onRemove}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

type FormProps = {
  onClose: () => void;
  onAdded: (bookedCount: number) => Promise<void>;
};

function useAddException(onAdded: FormProps["onAdded"]) {
  const trpc = useTRPC();
  const add = useMutation(trpc.doctor.addException.mutationOptions());
  return {
    isError: add.isError,
    submit: async (exception: ScheduleException) => {
      let bookedCount;
      try {
        ({ bookedCount } = await add.mutateAsync(exception));
      } catch {
        return; // Shown in the form, from `isError`.
      }
      await onAdded(bookedCount);
    },
  };
}

const getToday = () => toCairo(new Date()).date;

function AddDaysOff({ onClose, onAdded }: FormProps) {
  const t = useTranslations("doctorProfile.exceptions");
  const { submit, isError } = useAddException(onAdded);
  const { control, handleSubmit, formState } = useForm<
    z.infer<typeof daysOffSchema>
  >({
    resolver: zodResolver(daysOffSchema),
    defaultValues: { type: "TIME_OFF", from: "", to: "", reason: "" },
  });
  return (
    <RecordSheet
      title={t("offTitle")}
      description={t("offBody")}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit(submit)}
        className="flex flex-col gap-5"
      >
        <TextField
          control={control}
          name="from"
          type="date"
          min={getToday()}
          label={t("firstDay")}
          error={t("dateError")}
        />
        <TextField
          control={control}
          name="to"
          type="date"
          min={getToday()}
          label={t("lastDay")}
          error={t("lastError")}
        />
        <TextField
          control={control}
          name="reason"
          label={t("reason")}
          error={t("reasonError")}
        />
        <SaveButton
          isError={isError && !formState.isSubmitting}
          isSending={formState.isSubmitting}
        />
      </form>
    </RecordSheet>
  );
}

function AddExtraHours({
  profile,
  onClose,
  onAdded,
}: FormProps & { profile: DoctorProfile }) {
  const t = useTranslations("doctorProfile.exceptions");
  const tHours = useTranslations("doctorProfile.hours");
  const places = usePlaceChoices(profile);
  const { submit, isError } = useAddException(onAdded);
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof extraHoursSchema>,
    unknown,
    z.output<typeof extraHoursSchema>
  >({
    resolver: zodResolver(extraHoursSchema),
    defaultValues: {
      type: "EXTRA_HOURS",
      date: "",
      startTime: "17:00",
      endTime: "21:00",
      branchId: places[0]?.[0] ?? null,
      reason: "",
    },
  });
  return (
    <RecordSheet
      title={t("extraTitle")}
      description={t("extraBody")}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit(submit)}
        className="flex flex-col gap-5"
      >
        <TextField
          control={control}
          name="date"
          type="date"
          min={getToday()}
          label={t("date")}
          error={t("dateError")}
        />
        <div className="grid grid-cols-2 gap-4">
          <TextField
            control={control}
            name="startTime"
            type="time"
            label={tHours("from")}
            error={tHours("orderError")}
          />
          <TextField
            control={control}
            name="endTime"
            type="time"
            label={tHours("to")}
            error={tHours("orderError")}
          />
        </div>
        <SelectField
          control={control}
          name="branchId"
          label={tHours("where")}
          error={tHours("placeError")}
          nothing={
            profile.feeTelehealthPiasters === null ? undefined : tHours("video")
          }
          choices={places}
        />
        <TextField
          control={control}
          name="reason"
          label={t("reason")}
          error={t("reasonError")}
        />
        <SaveButton
          isError={isError && !formState.isSubmitting}
          isSending={formState.isSubmitting}
        />
      </form>
    </RecordSheet>
  );
}

function SaveButton({
  isError,
  isSending,
}: {
  isError: boolean;
  isSending: boolean;
}) {
  const t = useTranslations("doctorProfile.exceptions");
  return (
    <>
      {isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <SubmitButton isSending={isSending}>{t("save")}</SubmitButton>
    </>
  );
}
