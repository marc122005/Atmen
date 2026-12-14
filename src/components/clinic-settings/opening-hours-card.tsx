"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type Branch,
  useClinicSettings,
} from "~/components/clinic-settings/use-clinic";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Switch } from "~/components/ui/switch";
import { formatWeekday } from "~/lib/format";
import { WEEK } from "~/lib/time";
import { type OpenDays, openingHoursFormSchema } from "~/schemas/clinic";
import { useTRPC } from "~/trpc/react";

/** When the branch that is chosen in the header is open. */
export function OpeningHoursCard({ branchId }: { branchId: string }) {
  const t = useTranslations("clinicSettings.hours");
  const tSettings = useTranslations("clinicSettings");
  const { data, isError, refetch, reload } = useClinicSettings();
  const branch = data?.branches.find(({ id }) => id === branchId);
  return (
    <SettingsCard title={t("title")}>
      {branch ? (
        <>
          <p className="text-sm text-muted-foreground">
            {tSettings("ofBranch", { name: branch.name })}
          </p>
          {/* The key makes a new form for another branch. */}
          <HoursForm key={branch.id} branch={branch} reload={reload} />
        </>
      ) : (
        <CardPlaceholder
          rows={4}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}

const USUAL_HOURS = { startTime: "09:00", endTime: "21:00" };

const getFormValues = ({ openDays }: Branch) => ({
  days: WEEK.map((weekday) => {
    const day = openDays.find((open) => open.weekday === weekday);
    return { ...USUAL_HOURS, ...day, weekday, isOpen: Boolean(day) };
  }),
});

function HoursForm({
  branch,
  reload,
}: {
  branch: Branch;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("clinicSettings.hours");
  const tSettings = useTranslations("clinicSettings");
  const locale = useLocale();
  const trpc = useTRPC();
  const [isSaved, setIsSaved] = useState(false);
  const save = useMutation(trpc.clinic.setOpeningHours.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof openingHoursFormSchema>,
    unknown,
    OpenDays
  >({
    resolver: zodResolver(openingHoursFormSchema),
    defaultValues: getFormValues(branch),
  });
  const days = useWatch({ control, name: "days" });
  const submit = handleSubmit(async (openDays) => {
    setIsSaved(false);
    try {
      await save.mutateAsync({ branchId: branch.id, days: openDays });
    } catch {
      return; // Shown below, from `save.isError`.
    }
    await reload();
    setIsSaved(true);
  });
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 divide-y *:not-last:pb-3">
        {days.map(({ weekday, isOpen }, index) => {
          const day = formatWeekday(weekday, locale);
          return (
            <fieldset key={weekday} className="flex flex-col gap-3">
              <legend className="sr-only">{day}</legend>
              <SettingRow title={day} detail={isOpen ? null : t("closed")}>
                <Controller
                  control={control}
                  name={`days.${index}.isOpen`}
                  render={({ field: { value, onChange } }) => (
                    <Switch
                      aria-label={t("open", { day })}
                      checked={value}
                      onCheckedChange={onChange}
                    />
                  )}
                />
              </SettingRow>
              {isOpen && (
                <div className="grid grid-cols-2 items-start gap-3">
                  <TextField
                    control={control}
                    name={`days.${index}.startTime`}
                    type="time"
                    label={t("from")}
                    error={t("error")}
                  />
                  <TextField
                    control={control}
                    name={`days.${index}.endTime`}
                    type="time"
                    label={t("to")}
                    error={t("error")}
                  />
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
      {save.isError && !formState.isSubmitting && (
        <AuthAlert>{tSettings("failed")}</AuthAlert>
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
