"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type DoctorProfile,
  useDoctorProfile,
} from "~/components/doctor-profile/use-doctor";
import { FormField, TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Textarea } from "~/components/ui/textarea";
import { getInitials } from "~/lib/initials";
import {
  doctorProfileFormSchema,
  type DoctorProfileUpdate,
} from "~/schemas/doctor";
import { useTRPC } from "~/trpc/react";

type Choice = { id: string; name: string };

export function AboutCard({ specialties }: { specialties: Choice[] }) {
  const t = useTranslations("doctorProfile.about");
  const { data, isError, refetch, reload } = useDoctorProfile();
  return (
    <SettingsCard title={t("title")}>
      {data ? (
        <>
          <Identity profile={data} />
          <AboutForm profile={data} specialties={specialties} reload={reload} />
        </>
      ) : (
        <CardPlaceholder
          rows={5}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}

function Identity({ profile }: { profile: DoctorProfile }) {
  const t = useTranslations("doctorProfile.about");
  const tRecords = useTranslations("records");
  const { name, title, yearsExperience, licenseNumber } = profile;
  return (
    <div className="flex items-center gap-4">
      <Avatar>
        <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <p className="text-xl font-bold break-words">
          {tRecords("doctor", { name })}
        </p>
        {Boolean(title ?? yearsExperience) && (
          <p className="text-sm break-words text-muted-foreground">
            {[
              title,
              yearsExperience !== null &&
                t("years", { count: yearsExperience }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {profile.verificationStatus === "APPROVED" && (
          <Badge className="whitespace-normal">
            <BadgeCheck aria-hidden />
            {t("verified", { number: `⁦${licenseNumber}⁩` })}
          </Badge>
        )}
      </div>
    </div>
  );
}

function AboutForm({
  profile,
  specialties,
  reload,
}: {
  profile: DoctorProfile;
  specialties: Choice[];
  reload: () => Promise<void>;
}) {
  const t = useTranslations("doctorProfile");
  const trpc = useTRPC();
  const router = useRouter();
  const [isSaved, setIsSaved] = useState(false);
  const update = useMutation(trpc.doctor.updateProfile.mutationOptions());
  const [main = "", other = null] = profile.specialtyIds;
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof doctorProfileFormSchema>,
    unknown,
    DoctorProfileUpdate
  >({
    resolver: zodResolver(doctorProfileFormSchema),
    defaultValues: {
      title: profile.title ?? "",
      yearsExperience: String(profile.yearsExperience ?? ""),
      specialtyId: main,
      otherSpecialtyId: other,
      bioAr: profile.bioAr ?? "",
      bioEn: profile.bioEn ?? "",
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
    // The specialty is also in the sidebar.
    router.refresh();
  });
  const choices = specialties.map(({ id, name }) => [id, name] as const);

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          control={control}
          name="title"
          label={t("about.professionalTitle")}
          placeholder={t("about.titleHint")}
          error={t("about.titleError")}
        />
        <TextField
          control={control}
          name="yearsExperience"
          inputMode="numeric"
          isLatin
          label={t("about.yearsLabel")}
          error={t("about.yearsError")}
        />
        <SelectField
          control={control}
          name="specialtyId"
          label={t("about.specialty")}
          error={t("about.specialtyError")}
          choices={choices}
        />
        <SelectField
          control={control}
          name="otherSpecialtyId"
          label={t("about.other")}
          error={t("about.otherError")}
          nothing={t("about.none")}
          choices={choices}
        />
      </div>
      {(["bioAr", "bioEn"] as const).map((name) => (
        <FormField
          key={name}
          control={control}
          name={name}
          label={t(`about.${name}`)}
          error={t("about.bioError")}
        >
          {({ field, a11y }) => (
            <Textarea
              {...field}
              {...a11y}
              value={String(field.value ?? "")}
              lang={name === "bioAr" ? "ar" : "en"}
              dir={name === "bioAr" ? "rtl" : "ltr"}
            />
          )}
        </FormField>
      ))}
      {update.isError && !formState.isSubmitting && (
        <AuthAlert>{t("failed")}</AuthAlert>
      )}
      {isSaved && <AuthAlert tone="success">{t("about.saved")}</AuthAlert>}
      <SubmitButton
        size="default"
        className="self-start"
        isSending={formState.isSubmitting}
      >
        {t("about.save")}
      </SubmitButton>
    </form>
  );
}
