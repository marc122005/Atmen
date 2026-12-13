"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FileUpload } from "~/components/forms/file-upload";
import { FormField, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";
import { SIGNED_VIEW_URL_TTL_SECONDS } from "~/lib/constants";
import { updateProfileSchema } from "~/schemas/patient";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { Governorate, Sex } from "../../../generated/prisma/enums";

type Profile = RouterOutputs["patient"]["profile"]["get"];

/** A choice of its own, because a Select can't be emptied. */
const NO_GOVERNORATE = "NONE";

const getFormValues = (
  profile: Profile,
): z.input<typeof updateProfileSchema> => ({
  name: profile.name,
  phone: profile.phone ?? "",
  dateOfBirth: profile.dateOfBirth,
  sex: profile.sex,
  governorate: profile.governorate,
  nationalId: "",
  avatarFileId: "",
});

export function PersonalDetailsCard() {
  const t = useTranslations("settings.profile");
  const trpc = useTRPC();
  const query = useQuery(
    trpc.patient.profile.get.queryOptions(undefined, {
      // Each time makes a new link to the picture, which is written in the audit log.
      staleTime: SIGNED_VIEW_URL_TTL_SECONDS * 1000,
      refetchOnWindowFocus: false,
    }),
  );
  return (
    <SettingsCard title={t("title")}>
      {query.data ? (
        <ProfileForm profile={query.data} />
      ) : (
        <CardPlaceholder
          rows={5}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      )}
    </SettingsCard>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const t = useTranslations("settings.profile");
  const tFields = useTranslations("auth.fields");
  const tGovernorate = useTranslations("governorates");
  const locale = useLocale();
  const dir = TEXT_DIRECTION[locale];
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const emailId = useId();
  const [isSaved, setIsSaved] = useState(false);
  const update = useMutation(trpc.patient.profile.update.mutationOptions());
  const { control, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: getFormValues(profile),
  });

  const submit = handleSubmit(async (values) => {
    setIsSaved(false);
    try {
      await update.mutateAsync(values);
    } catch {
      return; // Shown below, from `update.error`.
    }
    setIsSaved(true);
    const { queryKey } = trpc.patient.profile.get.queryOptions();
    await queryClient.invalidateQueries({ queryKey });
    const saved = queryClient.getQueryData(queryKey);
    if (saved) reset(getFormValues(saved));
    // The name is also in the sidebar.
    router.refresh();
  });

  const problem = update.error?.message;
  const governorates = Object.values(Governorate)
    .map((value) => ({ value, name: tGovernorate(value) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar>
          {profile.avatarUrl && (
            <AvatarImage src={profile.avatarUrl} alt={t("picture")} />
          )}
          <AvatarFallback aria-hidden>
            {profile.name.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <FormField
          control={control}
          name="avatarFileId"
          label={t("picture")}
          error={t("pictureError")}
          className="min-w-0 sm:flex-1"
        >
          {({ field: { value, onChange }, a11y }) => (
            <FileUpload
              {...a11y}
              kind="AVATAR"
              value={value ?? ""}
              onChange={onChange}
            />
          )}
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          control={control}
          name="name"
          autoComplete="name"
          label={tFields("name.label")}
          error={tFields("name.error")}
        />
        <TextField
          control={control}
          name="phone"
          type="tel"
          autoComplete="tel"
          isLatin
          label={tFields("phone.label")}
          placeholder={tFields("phone.placeholder")}
          error={tFields("phone.error")}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor={emailId}>{tFields("email.label")}</Label>
          <Input
            id={emailId}
            type="email"
            value={profile.email}
            readOnly
            dir="ltr"
            className="bg-muted text-muted-foreground rtl:text-end"
          />
        </div>
        <TextField
          control={control}
          name="dateOfBirth"
          type="date"
          autoComplete="bday"
          label={tFields("dateOfBirth.label")}
          error={tFields("dateOfBirth.error")}
        />
        <FormField
          control={control}
          name="sex"
          label={t("sex")}
          error={t("sexError")}
        >
          {({ field: { onChange, value, ref, ...field }, a11y }) => (
            <Select
              {...field}
              dir={dir}
              value={value ?? ""}
              onValueChange={onChange}
            >
              <SelectTrigger ref={ref} {...a11y}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {Object.values(Sex).map((sex) => (
                  <SelectItem key={sex} value={sex}>
                    {t(sex)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField
          control={control}
          name="governorate"
          label={t("governorate")}
          error={t("governorateError")}
        >
          {({ field: { onChange, value, ref, ...field }, a11y }) => (
            <Select
              {...field}
              dir={dir}
              value={value ?? NO_GOVERNORATE}
              onValueChange={(chosen) =>
                onChange(chosen === NO_GOVERNORATE ? null : chosen)
              }
            >
              <SelectTrigger ref={ref} {...a11y}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={NO_GOVERNORATE}>
                  {t("noGovernorate")}
                </SelectItem>
                {governorates.map(({ value, name }) => (
                  <SelectItem key={value} value={value}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <TextField
            control={control}
            name="nationalId"
            inputMode="numeric"
            autoComplete="off"
            isLatin
            label={tFields("nationalId.label")}
            placeholder={
              profile.maskedNationalId
                ? // Keeps the dots after the digits in Arabic too.
                  `⁦${profile.maskedNationalId}⁩`
                : tFields("nationalId.placeholder")
            }
            error={tFields("nationalId.error")}
          />
          {profile.maskedNationalId && (
            <p className="text-[0.8125rem] text-muted-foreground">
              {t("nationalIdNote")}
            </p>
          )}
        </div>
      </div>
      {problem && (
        <AuthAlert>
          {problem === "NATIONAL_ID_TAKEN" || problem === "TOO_MANY_ATTEMPTS"
            ? t(`problems.${problem}`)
            : t("problems.failed")}
        </AuthAlert>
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
