"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type DoctorProfile,
  useDoctorProfile,
} from "~/components/doctor-profile/use-doctor";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { type DoctorFees, doctorFeesFormSchema } from "~/schemas/doctor";
import { toPounds } from "~/schemas/money";
import { useTRPC } from "~/trpc/react";

export function FeesCard() {
  const t = useTranslations("doctorProfile.fees");
  const { data, isError, refetch, reload } = useDoctorProfile();
  return (
    <SettingsCard title={t("title")}>
      {data ? (
        <FeesForm profile={data} reload={reload} />
      ) : (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}

function FeesForm({
  profile: { feeInClinicPiasters, feeTelehealthPiasters },
  reload,
}: {
  profile: DoctorProfile;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("doctorProfile");
  const trpc = useTRPC();
  const [isSaved, setIsSaved] = useState(false);
  const update = useMutation(trpc.doctor.updateFees.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof doctorFeesFormSchema>,
    unknown,
    DoctorFees
  >({
    resolver: zodResolver(doctorFeesFormSchema),
    defaultValues: {
      inClinic: toPounds(feeInClinicPiasters),
      telehealth: toPounds(feeTelehealthPiasters),
      acceptsVideo: feeTelehealthPiasters !== null,
    },
  });
  const submit = handleSubmit(async (values) => {
    setIsSaved(false);
    try {
      await update.mutateAsync(values);
    } catch {
      return; // Shown below, from `update.isError`.
    }
    await reload();
    setIsSaved(true);
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          control={control}
          name="inClinic"
          inputMode="decimal"
          isLatin
          label={t("fees.inClinic")}
          error={t("fees.error")}
        />
        <TextField
          control={control}
          name="telehealth"
          inputMode="decimal"
          isLatin
          label={t("fees.video")}
          error={t("fees.videoError")}
        />
      </div>
      <Controller
        control={control}
        name="acceptsVideo"
        render={({ field: { value, onChange } }) => (
          <SwitchRow
            title={t("fees.accepts")}
            detail={t("fees.acceptsHint")}
            checked={value}
            onCheckedChange={onChange}
          />
        )}
      />
      {update.isError && !formState.isSubmitting && (
        <AuthAlert>{t("failed")}</AuthAlert>
      )}
      {isSaved && <AuthAlert tone="success">{t("fees.saved")}</AuthAlert>}
      <SubmitButton
        size="default"
        className="self-start"
        isSending={formState.isSubmitting}
      >
        {t("fees.save")}
      </SubmitButton>
    </form>
  );
}
