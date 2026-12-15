"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Controller, type DefaultValues, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type Choice,
  ClinicFields,
  DoctorFields,
  EMAIL_TAKEN,
  PatientFields,
} from "~/components/auth/sign-up-fields";
import { StepIndicator } from "~/components/auth/step-indicator";
import { useAuthError } from "~/components/auth/use-auth-error";
import { FieldError } from "~/components/forms/form-field";
import type { AreaChoice } from "~/components/forms/area-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Checkbox } from "~/components/ui/checkbox";
import { ROUTES } from "~/lib/routes";
import { authClient } from "~/lib/auth-client";
import { type AccountType, type SignUp, signUpSchema } from "~/schemas/auth";

export type SignUpInput = z.input<typeof signUpSchema>;

const EMPTY = {
  name: "",
  email: "",
  password: "",
  nationalId: "",
  phone: "",
  dateOfBirth: "",
  specialtyId: "",
  licenseNumber: "",
  licenseFile: "",
  clinicNameAr: "",
  clinicNameEn: "",
  areaId: "",
  addressLine: "",
};

export function SignUpForm({
  accountType,
  specialties,
  areas,
  onSent,
}: {
  accountType: AccountType;
  specialties: Choice[];
  areas: AreaChoice[];
  onSent: (email: string) => void;
}) {
  const t = useTranslations("auth");
  const { error, showError, clearError } = useAuthError();
  const defaultValues: DefaultValues<SignUpInput> = { ...EMPTY, accountType };
  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { isSubmitting },
  } = useForm<SignUpInput, unknown, SignUp>({
    resolver: zodResolver(signUpSchema),
    defaultValues,
  });

  // What was already typed stays when someone changes their mind about the account type.
  useEffect(() => {
    setValue("accountType", accountType);
    clearErrors();
    clearError();
  }, [accountType, setValue, clearErrors, clearError]);

  // What the server said no to. Sending it again without a change would only use up an attempt.
  const [takenEmail, setTakenEmail] = useState<string | null>(null);
  const showTaken = () =>
    setError("email", { type: EMAIL_TAKEN }, { shouldFocus: true });

  const submit = handleSubmit(async (values) => {
    clearError();
    const email = values.email.toLowerCase();
    if (email === takenEmail) return showTaken();
    const { error } = await authClient.signUp.email(values);
    if (!error) return onSent(values.email);
    if (error.code !== EMAIL_TAKEN) return showError(error);
    setTakenEmail(email);
    showTaken();
  });
  const isPatient = accountType === "PATIENT";

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-4.5 rounded-2xl border bg-card p-5 shadow-card sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">{t("signUp.details")}</h2>
        <StepIndicator step={1} />
      </div>
      {error && <AuthAlert>{error}</AuthAlert>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {isPatient && <PatientFields control={control} />}
        {accountType === "DOCTOR" && (
          <DoctorFields control={control} specialties={specialties} />
        )}
        {accountType === "CLINIC" && (
          <ClinicFields control={control} areas={areas} />
        )}
      </div>
      <p className="rounded-md bg-sage px-4 py-3.5 text-sm text-primary">
        {t(isPatient ? "signUp.nationalIdNote" : "signUp.reviewNote")}
      </p>
      <Controller
        control={control}
        name="agreesToTerms"
        render={({
          field: { value, onChange, ...field },
          fieldState: { invalid },
        }) => (
          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 px-1 py-1 text-sm leading-relaxed text-muted-foreground">
              <Checkbox
                {...field}
                className="mt-0.5"
                checked={value ?? false}
                onCheckedChange={(checked) =>
                  onChange(checked === true ? true : undefined)
                }
                aria-invalid={invalid}
                aria-describedby={invalid ? "agree-error" : undefined}
              />
              <span>
                {t.rich(
                  isPatient ? "signUp.agree" : "signUp.agreeProfessional",
                  {
                    terms: (chunks) => (
                      <LegalLink href={ROUTES.terms}>{chunks}</LegalLink>
                    ),
                    privacy: (chunks) => (
                      <LegalLink href={ROUTES.privacy}>{chunks}</LegalLink>
                    ),
                  },
                )}
              </span>
            </label>
            {invalid && (
              <FieldError id="agree-error">
                {t("fields.agreesToTerms.error")}
              </FieldError>
            )}
          </div>
        )}
      />
      <SubmitButton isSending={isSubmitting}>{t("signUp.submit")}</SubmitButton>
    </form>
  );
}

/** In its own tab, so what was typed in the form isn't lost. */
function LegalLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      className="rounded-sm font-bold text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </a>
  );
}
