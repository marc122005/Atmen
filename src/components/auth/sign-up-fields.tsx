"use client";

import { useLocale, useTranslations } from "next-intl";
import { type Control, useFormState } from "react-hook-form";

import type { SignUpInput } from "~/components/auth/sign-up-form";
import { type AreaChoice, AreaField } from "~/components/forms/area-field";
import { FileUpload } from "~/components/forms/file-upload";
import { FormField, TextField } from "~/components/forms/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type SignUp,
} from "~/schemas/auth";

export type Choice = { id: string; name: string };

type FieldsProps = { control: Control<SignUpInput, unknown, SignUp> };

/** The server's code for an email that has an account, and the type of that error in the form. */
export const EMAIL_TAKEN = "EMAIL_TAKEN";

function NameField({ control }: FieldsProps) {
  const t = useTranslations("auth.fields");
  return (
    <TextField
      control={control}
      name="name"
      autoComplete="name"
      label={t("name.label")}
      placeholder={t("name.placeholder")}
      error={t("name.error")}
    />
  );
}

function EmailField({ control }: FieldsProps) {
  const t = useTranslations("auth.fields");
  const { errors } = useFormState({ control, name: "email" });
  const isTaken = errors.email?.type === EMAIL_TAKEN;
  return (
    <TextField
      control={control}
      name="email"
      type="email"
      autoComplete="email"
      isLatin
      label={t("email.label")}
      placeholder={t("email.placeholder")}
      error={t(isTaken ? "email.taken" : "email.error")}
    />
  );
}

function PasswordField({ control }: FieldsProps) {
  const t = useTranslations("auth.fields");
  return (
    <TextField
      control={control}
      name="password"
      type="password"
      autoComplete="new-password"
      isLatin
      label={t("newPassword.label")}
      placeholder={t("newPassword.placeholder", { min: MIN_PASSWORD_LENGTH })}
      error={t("newPassword.error", {
        min: MIN_PASSWORD_LENGTH,
        max: MAX_PASSWORD_LENGTH,
      })}
    />
  );
}

export function PatientFields({ control }: FieldsProps) {
  const t = useTranslations("auth.fields");
  return (
    <>
      <NameField control={control} />
      <TextField
        control={control}
        name="nationalId"
        inputMode="numeric"
        autoComplete="off"
        isLatin
        label={t("nationalId.label")}
        placeholder={t("nationalId.placeholder")}
        error={t("nationalId.error")}
      />
      <TextField
        control={control}
        name="phone"
        type="tel"
        autoComplete="tel"
        isLatin
        label={t("phone.label")}
        placeholder={t("phone.placeholder")}
        error={t("phone.error")}
      />
      <EmailField control={control} />
      <TextField
        control={control}
        name="dateOfBirth"
        type="date"
        autoComplete="bday"
        label={t("dateOfBirth.label")}
        error={t("dateOfBirth.error")}
      />
      <PasswordField control={control} />
    </>
  );
}

export function DoctorFields({
  control,
  specialties,
}: FieldsProps & { specialties: Choice[] }) {
  const t = useTranslations("auth");
  const dir = TEXT_DIRECTION[useLocale()];
  return (
    <>
      <NameField control={control} />
      <EmailField control={control} />
      <PasswordField control={control} />
      <FormField
        control={control}
        name="specialtyId"
        label={t("fields.specialtyId.label")}
        error={t("fields.specialtyId.error")}
      >
        {({ field: { onChange, value, ref, ...field }, a11y }) => (
          <Select
            {...field}
            dir={dir}
            value={String(value ?? "")}
            onValueChange={onChange}
          >
            <SelectTrigger ref={ref} {...a11y}>
              <SelectValue placeholder={t("signUp.specialty")} />
            </SelectTrigger>
            <SelectContent position="popper">
              {specialties.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <LicenseFields control={control} />
    </>
  );
}

export function ClinicFields({
  control,
  areas,
}: FieldsProps & { areas: AreaChoice[] }) {
  const t = useTranslations("auth");
  return (
    <>
      <NameField control={control} />
      <EmailField control={control} />
      <PasswordField control={control} />
      <TextField
        control={control}
        name="clinicNameAr"
        lang="ar"
        dir="rtl"
        label={t("fields.clinicNameAr.label")}
        error={t("fields.clinicNameAr.error")}
      />
      <TextField
        control={control}
        name="clinicNameEn"
        lang="en"
        isLatin
        label={t("fields.clinicNameEn.label")}
        error={t("fields.clinicNameEn.error")}
      />
      <AreaField control={control} name="areaId" areas={areas} />
      <TextField
        control={control}
        name="addressLine"
        autoComplete="street-address"
        label={t("fields.addressLine.label")}
        error={t("fields.addressLine.error")}
      />
      <LicenseFields control={control} />
    </>
  );
}

function LicenseFields({ control }: FieldsProps) {
  const t = useTranslations("auth");
  return (
    <>
      <TextField
        control={control}
        name="licenseNumber"
        autoComplete="off"
        isLatin
        label={t("fields.licenseNumber.label")}
        error={t("fields.licenseNumber.error")}
      />
      <FormField
        control={control}
        name="licenseFile"
        label={t("fields.licenseFile.label")}
        error={t("fields.licenseFile.error")}
      >
        {({ field: { value, onChange }, a11y }) => (
          <FileUpload
            {...a11y}
            kind="LICENSE"
            value={String(value ?? "")}
            onChange={onChange}
          />
        )}
      </FormField>
    </>
  );
}
