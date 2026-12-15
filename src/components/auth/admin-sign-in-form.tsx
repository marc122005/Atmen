"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { CODE_ERRORS, useAuthError } from "~/components/auth/use-auth-error";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { authClient } from "~/lib/auth-client";
import { ACCOUNT_TYPE_HEADER } from "~/lib/constants";
import { ROUTES } from "~/lib/routes";
import { adminSignInSchema, type SignInType } from "~/schemas/auth";

/** Both steps of signing in at once. */
export function AdminSignInForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const { error, showError, clearError } = useAuthError();
  // Stays true while the next page loads.
  const [isSending, setIsSending] = useState(false);
  const { control, handleSubmit, setError, resetField } = useForm({
    resolver: zodResolver(adminSignInSchema),
    defaultValues: { email: "", password: "", code: "" },
  });

  const submit = handleSubmit(async ({ email, password, code }) => {
    clearError();
    setIsSending(true);
    const result = await authClient.signIn.email(
      {
        email,
        password,
        // Over when the browser closes.
        rememberMe: false,
      },
      { headers: { [ACCOUNT_TYPE_HEADER]: "ADMIN" satisfies SignInType } },
    );
    if (result.error) {
      showError(result.error);
      return setIsSending(false);
    }
    if ("twoFactorRedirect" in result.data) {
      if (!code) {
        setError("code", { type: "required" }, { shouldFocus: true });
        return setIsSending(false);
      }
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) {
        showError(error, CODE_ERRORS);
        resetField("code");
        return setIsSending(false);
      }
    }
    router.replace(ROUTES.start);
    router.refresh();
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && <AuthAlert>{error}</AuthAlert>}
      <TextField
        control={control}
        name="email"
        type="email"
        autoComplete="username"
        isLatin
        label={t("admin.email")}
        error={t("fields.email.error")}
      />
      <TextField
        control={control}
        name="password"
        type="password"
        autoComplete="current-password"
        isLatin
        label={t("fields.password.label")}
        error={t("fields.password.error")}
      />
      <TextField
        control={control}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        isLatin
        label={t("admin.code")}
        error={t("fields.code.error")}
      />
      <SubmitButton isSending={isSending}>{t("admin.submit")}</SubmitButton>
      <p className="flex items-center gap-2.5 rounded-md bg-destructive-soft px-3.5 py-3 text-sm text-destructive">
        <LockKeyhole aria-hidden className="size-4 shrink-0" />
        {t("admin.restricted")}
      </p>
    </form>
  );
}
