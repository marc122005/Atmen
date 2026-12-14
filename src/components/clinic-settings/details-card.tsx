"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type ClinicSettings,
  useClinicSettings,
} from "~/components/clinic-settings/use-clinic";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { FileUpload } from "~/components/forms/file-upload";
import { FormField, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { getInitials } from "~/lib/initials";
import { clinicContactSchema } from "~/schemas/clinic";
import { useTRPC } from "~/trpc/react";

export function DetailsCard() {
  const t = useTranslations("clinicSettings.details");
  const { data, isError, refetch } = useClinicSettings();
  return (
    <SettingsCard title={t("title")}>
      {data ? (
        <DetailsForm clinic={data} />
      ) : (
        <CardPlaceholder
          rows={3}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}

const getFormValues = ({ phone, email }: ClinicSettings) => ({
  phone: phone ?? "",
  email: email ?? "",
  logoFileId: "",
});

function DetailsForm({ clinic }: { clinic: ClinicSettings }) {
  const t = useTranslations("clinicSettings.details");
  const tSettings = useTranslations("clinicSettings");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const name = useLocalName()(clinic);
  const [isSaved, setIsSaved] = useState(false);
  const update = useMutation(trpc.clinic.updateContact.mutationOptions());
  const { control, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(clinicContactSchema),
    defaultValues: getFormValues(clinic),
  });
  const submit = handleSubmit(async (values) => {
    setIsSaved(false);
    try {
      await update.mutateAsync(values);
    } catch {
      return; // Shown below, from `update.isError`.
    }
    const { queryKey } = trpc.clinic.settings.queryOptions();
    await queryClient.invalidateQueries({ queryKey });
    const saved = queryClient.getQueryData(queryKey);
    if (saved) reset(getFormValues(saved));
    setIsSaved(true);
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex items-center gap-3.5">
        <Avatar>
          {clinic.logoUrl && (
            <AvatarImage src={clinic.logoUrl} alt={t("logo")} />
          )}
          <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <p className="text-lg font-bold break-words">
            <bdi>{name}</bdi>
          </p>
          <Badge className="max-w-full whitespace-normal">
            <BadgeCheck aria-hidden />
            {t("license", { number: clinic.licenseNumber })}
          </Badge>
        </div>
      </div>
      <FormField
        control={control}
        name="logoFileId"
        label={t("logo")}
        error={t("logoError")}
      >
        {({ field: { value, onChange }, a11y }) => (
          <FileUpload
            {...a11y}
            kind="CLINIC_LOGO"
            value={value}
            onChange={onChange}
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          control={control}
          name="phone"
          type="tel"
          isLatin
          label={tSettings("phone")}
          error={tSettings("phoneError")}
        />
        <TextField
          control={control}
          name="email"
          type="email"
          isLatin
          label={t("email")}
          error={t("emailError")}
        />
      </div>
      {update.isError && !formState.isSubmitting && (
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
