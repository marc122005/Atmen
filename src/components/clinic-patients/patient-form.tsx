"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { type DefaultValues, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { toCairo } from "~/lib/time";
import {
  type ClinicPatientDetails,
  clinicPatientSchema,
} from "~/schemas/clinic-patient";
import { Sex } from "../../../generated/prisma/enums";

type FormValues = z.input<typeof clinicPatientSchema>;

const EMPTY = {
  name: "",
  phone: "",
  dateOfBirth: "",
  allergies: "",
  chronicConditions: "",
};

/** What a clinic writes down about someone, for a new person and for changing it later. */
export function PatientForm({
  values = EMPTY,
  submit,
  onSubmit,
  children,
}: {
  values?: DefaultValues<FormValues>;
  submit: string;
  /** Throws when it isn't saved. */
  onSubmit: (details: ClinicPatientDetails) => Promise<void>;
  /** Above the button. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("clinicPatients.form");
  const tPatients = useTranslations("patients");
  const { control, handleSubmit, reset, setError, formState } = useForm<
    FormValues,
    unknown,
    ClinicPatientDetails
  >({
    resolver: zodResolver(clinicPatientSchema),
    defaultValues: values,
  });
  const send = handleSubmit(async (details) => {
    try {
      await onSubmit(details);
    } catch {
      setError("root", {});
      return;
    }
    reset(values);
  });

  return (
    <form noValidate onSubmit={send} className="flex flex-col gap-4">
      <TextField
        control={control}
        name="name"
        autoComplete="off"
        label={t("name")}
        error={t("nameError")}
      />
      <TextField
        control={control}
        name="phone"
        type="tel"
        autoComplete="off"
        isLatin
        label={t("phone")}
        error={t("phoneError")}
      />
      <TextField
        control={control}
        name="dateOfBirth"
        type="date"
        max={toCairo(new Date()).date}
        label={t("dateOfBirth")}
        error={t("dateOfBirthError")}
      />
      <SelectField
        control={control}
        name="sex"
        label={t("sex")}
        error={t("sexError")}
        choices={Object.values(Sex).map(
          (value) => [value, tPatients(`sexLong.${value}`)] as const,
        )}
      />
      <TextField
        control={control}
        name="allergies"
        autoComplete="off"
        label={t("allergies")}
        placeholder={t("allergiesHint")}
        error={t("tooLong")}
      />
      <TextField
        control={control}
        name="chronicConditions"
        autoComplete="off"
        label={t("chronicConditions")}
        placeholder={t("chronicConditionsHint")}
        error={t("tooLong")}
      />
      {children}
      {formState.errors.root && !formState.isSubmitting && (
        <AuthAlert>{t("failed")}</AuthAlert>
      )}
      <SubmitButton isSending={formState.isSubmitting}>{submit}</SubmitButton>
    </form>
  );
}
