"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type DoctorProfile,
  useDoctorProfile,
  useLocalName,
} from "~/components/doctor-profile/use-doctor";
import { type AreaChoice, AreaField } from "~/components/forms/area-field";
import { FileUpload } from "~/components/forms/file-upload";
import { FormField, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { getInitials } from "~/lib/initials";
import { type ClinicDetails, clinicDetailsSchema } from "~/schemas/auth";
import { useTRPC } from "~/trpc/react";

export function WorkplacesCard({ areas }: { areas: AreaChoice[] }) {
  const t = useTranslations("doctorProfile.work");
  const { data, isError, refetch, reload } = useDoctorProfile();
  const [isAdding, setIsAdding] = useState(false);
  const [isAdded, setIsAdded] = useState(false);
  return (
    <SettingsCard title={t("title")}>
      {isAdded && <AuthAlert tone="success">{t("added")}</AuthAlert>}
      {!data ? (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.workplaces.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {data.workplaces.map((clinic) => (
            <Workplace key={clinic.id} clinic={clinic} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
      {data && !data.workplaces.some(({ isOwner }) => isOwner) && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => setIsAdding(true)}
        >
          <Plus aria-hidden />
          {t("add")}
        </Button>
      )}
      {isAdding && (
        <AddClinic
          areas={areas}
          onClose={() => setIsAdding(false)}
          onAdded={async () => {
            await reload();
            setIsAdding(false);
            setIsAdded(true);
          }}
        />
      )}
    </SettingsCard>
  );
}

function Workplace({
  clinic,
}: {
  clinic: DoctorProfile["workplaces"][number];
}) {
  const t = useTranslations("doctorProfile.work");
  const getName = useLocalName();
  const name = getName(clinic);
  const { verificationStatus, isOwner, branches } = clinic;
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-sage text-sm font-bold text-primary"
      >
        {getInitials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-bold break-words">
          <bdi>{name}</bdi>
        </p>
        {branches.map(({ id, area, addressLine }) => (
          <p
            key={id}
            className="text-[0.8125rem] break-words text-muted-foreground"
          >
            {getName(area)} · <bdi>{addressLine}</bdi>
          </p>
        ))}
      </div>
      {verificationStatus === "APPROVED" ? (
        <Badge>{t(isOwner ? "owner" : "linked")}</Badge>
      ) : (
        <Badge
          variant={verificationStatus === "PENDING" ? "warning" : "destructive"}
        >
          {t(verificationStatus === "PENDING" ? "pending" : "rejected")}
        </Badge>
      )}
    </li>
  );
}

const PROBLEMS = [
  "LICENSE_TAKEN",
  "LICENSE_FILE_EXPIRED",
  "ALREADY_OWNER",
] as const;

function AddClinic({
  areas,
  onClose,
  onAdded,
}: {
  areas: AreaChoice[];
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useTranslations("doctorProfile.work");
  const tFields = useTranslations("auth.fields");
  const trpc = useTRPC();
  const register = useMutation(trpc.doctor.registerClinic.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof clinicDetailsSchema>,
    unknown,
    ClinicDetails
  >({
    resolver: zodResolver(clinicDetailsSchema),
    defaultValues: {
      clinicNameAr: "",
      clinicNameEn: "",
      areaId: "",
      addressLine: "",
      licenseNumber: "",
      licenseFile: "",
    },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await register.mutateAsync(values);
    } catch {
      return; // Shown below, from `register.error`.
    }
    await onAdded();
  });
  const problem =
    PROBLEMS.find((code) => code === register.error?.message) ?? "failed";
  return (
    <RecordSheet
      title={t("formTitle")}
      description={t("formBody")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          control={control}
          name="clinicNameAr"
          lang="ar"
          dir="rtl"
          label={tFields("clinicNameAr.label")}
          error={tFields("clinicNameAr.error")}
        />
        <TextField
          control={control}
          name="clinicNameEn"
          lang="en"
          isLatin
          label={tFields("clinicNameEn.label")}
          error={tFields("clinicNameEn.error")}
        />
        <AreaField control={control} name="areaId" areas={areas} />
        <TextField
          control={control}
          name="addressLine"
          label={tFields("addressLine.label")}
          error={tFields("addressLine.error")}
        />
        <TextField
          control={control}
          name="licenseNumber"
          autoComplete="off"
          isLatin
          label={tFields("licenseNumber.label")}
          error={tFields("licenseNumber.error")}
        />
        <FormField
          control={control}
          name="licenseFile"
          label={tFields("licenseFile.label")}
          error={tFields("licenseFile.error")}
        >
          {({ field: { value, onChange }, a11y }) => (
            <FileUpload
              {...a11y}
              kind="LICENSE"
              value={value}
              onChange={onChange}
            />
          )}
        </FormField>
        {register.isError && !formState.isSubmitting && (
          <AuthAlert>{t(`problems.${problem}`)}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("submit")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
