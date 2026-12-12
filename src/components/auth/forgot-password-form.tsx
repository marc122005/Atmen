"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import Link from "next/link";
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
import { forgotPasswordSchema } from "~/schemas/auth";

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const { error, showError, clearError } = useAuthError();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const submit = handleSubmit(async ({ email }) => {
    clearError();
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: ROUTES.resetPassword,
    });
    if (error) showError(error);
    else setSentTo(email);
  });

  return (
    <AuthCard
      icon={<KeyRound />}
      title={t("forgot.title")}
      intro={t("forgot.intro")}
    >
      {sentTo ? (
        <AuthAlert tone="success">
          <p>
            {t.rich("forgot.sent", {
              email: sentTo,
              strong: (text) => (
                <strong dir="ltr" className="break-all">
                  {text}
                </strong>
              ),
            })}
          </p>
        </AuthAlert>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          {error && <AuthAlert>{error}</AuthAlert>}
          <TextField
            control={control}
            name="email"
            type="email"
            autoComplete="username"
            isLatin
            label={t("fields.email.label")}
            error={t("fields.email.error")}
          />
          <SubmitButton isSending={isSubmitting}>
            {t("forgot.submit")}
          </SubmitButton>
        </form>
      )}
      <Button asChild variant="ghost">
        <Link href={ROUTES.signIn}>{t("forgot.back")}</Link>
      </Button>
    </AuthCard>
  );
}
