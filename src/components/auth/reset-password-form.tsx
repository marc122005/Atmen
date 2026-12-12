"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { AuthCard } from "~/components/auth/auth-shell";
import { useAuthError } from "~/components/auth/use-auth-error";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { ROUTES } from "~/lib/routes";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  resetPasswordSchema,
} from "~/schemas/auth";

export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const { error, showError, clearError } = useAuthError();
  const [isExpired, setIsExpired] = useState(token === null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const submit = handleSubmit(async ({ password }) => {
    if (!token) return;
    clearError();
    const { error } = await authClient.resetPassword({
      token,
      newPassword: password,
    });
    if (!error) router.replace(`${ROUTES.signIn}?password=changed`);
    else if (error.code === "INVALID_TOKEN") setIsExpired(true);
    else showError(error);
  });

  if (isExpired)
    return (
      <AuthCard icon={<KeyRound />} title={t("reset.title")}>
        <AuthAlert>{t("reset.invalid")}</AuthAlert>
        <Button asChild size="lg">
          <Link href={ROUTES.forgotPassword}>{t("reset.again")}</Link>
        </Button>
      </AuthCard>
    );

  const passwordField = {
    control,
    type: "password",
    autoComplete: "new-password",
    isLatin: true,
  };
  return (
    <AuthCard
      icon={<KeyRound />}
      title={t("reset.title")}
      intro={t("reset.intro")}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {error && <AuthAlert>{error}</AuthAlert>}
        <TextField
          {...passwordField}
          name="password"
          label={t("fields.newPassword.label")}
          placeholder={t("fields.newPassword.placeholder", {
            min: MIN_PASSWORD_LENGTH,
          })}
          error={t("fields.newPassword.error", {
            min: MIN_PASSWORD_LENGTH,
            max: MAX_PASSWORD_LENGTH,
          })}
        />
        <TextField
          {...passwordField}
          name="confirmPassword"
          label={t("fields.confirmPassword.label")}
          error={t("fields.confirmPassword.error")}
        />
        <SubmitButton isSending={isSubmitting}>
          {t("reset.submit")}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
