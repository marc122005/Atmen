"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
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
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatWeekday } from "~/lib/format";
import {
  BUFFER_MINUTES,
  SLOT_MINUTES,
  type WorkingHours,
  workingHoursFormSchema,
} from "~/schemas/doctor";
import { useTRPC } from "~/trpc/react";

type FormValues = z.input<typeof workingHoursFormSchema>;

/** From Saturday, when the week starts in Egypt. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
const FIRST_HOURS = { weekday: "0", startTime: "17:00", endTime: "21:00" };
const DEFAULT_SLOT = 30;

const getFormValues = (schedule: DoctorSchedule): FormValues => ({
  slotMinutes: String(schedule.slotMinutes ?? DEFAULT_SLOT),
  bufferMinutes: String(schedule.bufferMinutes ?? 0),
  hours: schedule.hours
    .map((row) => ({ ...row, weekday: String(row.weekday) }))
    .sort(
      (a, b) =>
        WEEK.indexOf(Number(a.weekday)) - WEEK.indexOf(Number(b.weekday)),
    ),
});

export function HoursCard() {
  const t = useTranslations("doctorProfile.hours");
  const profile = useDoctorProfile();
  const schedule = useDoctorSchedule();
  return (
    <SettingsCard title={t("title")}>
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      {profile.data && schedule.data ? (
        <HoursForm
          profile={profile.data}
          schedule={schedule.data}
          reload={async () => (await schedule.refetch()).data}
        />
      ) : (
        <CardPlaceholder
          rows={4}
          isError={profile.isError || schedule.isError}
          onRetry={() => {
            void profile.refetch();
            void schedule.refetch();
          }}
        />
      )}
    </SettingsCard>
  );
}

function HoursForm({
  profile,
  schedule,
  reload,
}: {
  profile: DoctorProfile;
  schedule: DoctorSchedule;
  reload: () => Promise<DoctorSchedule | undefined>;
}) {
  const t = useTranslations("doctorProfile.hours");
  const tProfile = useTranslations("doctorProfile");
  const locale = useLocale();
  const trpc = useTRPC();
  const places = usePlaceChoices(profile);
  const [isSaved, setIsSaved] = useState(false);
  const save = useMutation(trpc.doctor.setWorkingHours.mutationOptions());
  const { control, handleSubmit, reset, formState } = useForm<
    FormValues,
    unknown,
    WorkingHours
  >({
    resolver: zodResolver(workingHoursFormSchema),
    defaultValues: getFormValues(schedule),
  });
  const { fields, append, remove } = useFieldArray({ control, name: "hours" });
  const rows = useWatch({ control, name: "hours" });
  const canDoVideo =
    profile.feeTelehealthPiasters !== null ||
    rows.some(({ branchId }) => branchId === null);
  const canWork = places.length > 0 || canDoVideo;

  const submit = handleSubmit(async (values) => {
    setIsSaved(false);
    try {
      await save.mutateAsync(values);
    } catch {
      return; // Shown below, from `save.isError`.
    }
    const saved = await reload();
    if (saved) reset(getFormValues(saved));
    setIsSaved(true);
  });

  /** The same hours on the next day, which is what most doctors need. */
  const addHours = () => {
    const last = rows.at(-1);
    append(
      last
        ? { ...last, weekday: String((Number(last.weekday) + 1) % 7) }
        : { ...FIRST_HOURS, branchId: places[0]?.[0] ?? null },
    );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          control={control}
          name="slotMinutes"
          label={t("length")}
          error={t("lengthError")}
          choices={SLOT_MINUTES.map(
            (count) => [String(count), t("minutes", { count })] as const,
          )}
        />
        <SelectField
          control={control}
          name="bufferMinutes"
          label={t("buffer")}
          error={t("bufferError")}
          choices={BUFFER_MINUTES.map(
            (count) =>
              [
                String(count),
                count ? t("minutes", { count }) : t("noBuffer"),
              ] as const,
          )}
        />
      </div>
      {fields.length ? (
        <div className="flex flex-col gap-4">
          {fields.map(({ id, weekday: firstWeekday }, index) => {
            // What is watched comes one render after the row itself.
            const weekday = rows[index]?.weekday ?? firstWeekday;
            const day = formatWeekday(Number(weekday), locale);
            const isOverlap =
              formState.errors.hours?.[index]?.startTime?.message === "OVERLAP";
            return (
              <fieldset
                key={id}
                className="grid grid-cols-2 items-start gap-3 border-b pb-4 sm:rounded-md sm:border sm:p-4 [&_input]:px-3"
              >
                <legend className="sr-only">
                  {t("row", { day, number: index + 1 })}
                </legend>
                <SelectField
                  control={control}
                  name={`hours.${index}.weekday`}
                  label={t("day")}
                  error={t("orderError")}
                  className="max-sm:col-span-2"
                  choices={WEEK.map(
                    (value) =>
                      [String(value), formatWeekday(value, locale)] as const,
                  )}
                />
                <SelectField
                  control={control}
                  name={`hours.${index}.branchId`}
                  label={t("where")}
                  error={t("placeError")}
                  className="max-sm:col-span-2"
                  nothing={canDoVideo ? t("video") : undefined}
                  choices={places}
                />
                <TextField
                  control={control}
                  name={`hours.${index}.startTime`}
                  type="time"
                  label={t("from")}
                  error={t(isOverlap ? "overlapError" : "orderError")}
                />
                <TextField
                  control={control}
                  name={`hours.${index}.endTime`}
                  type="time"
                  label={t("to")}
                  error={t("orderError")}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("remove", { day })}
                  className="col-span-2 justify-self-end"
                  onClick={() => remove(index)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </fieldset>
            );
          })}
        </div>
      ) : (
        <p>{t(canWork ? "empty" : "needsPlace")}</p>
      )}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={!canWork}
        onClick={addHours}
      >
        <Plus aria-hidden />
        {t("add")}
      </Button>
      <p className="text-[0.8125rem] text-muted-foreground">{t("midnight")}</p>
      {save.isError && !formState.isSubmitting && (
        <AuthAlert>{tProfile("failed")}</AuthAlert>
      )}
      {isSaved && <AuthAlert tone="success">{t("saved")}</AuthAlert>}
      <SubmitButton
        size="default"
        className="self-start"
        isSending={formState.isSubmitting}
      >
        {t("save")}
      </SubmitButton>
    </form>
  );
}
