"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { AuthCard } from "~/components/auth/auth-shell";
import { StepIndicator } from "~/components/auth/step-indicator";
import { useAuthError } from "~/components/auth/use-auth-error";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { ROUTES } from "~/lib/routes";

/** After signing up. Says the same whether or not the email already had an account (AUTH-09). */
export function CheckEmail({ email }: { email: string }) {
  const t = useTranslations("auth.checkEmail");
  const { error, showError, clearError } = useAuthError();
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");

  const resend = async () => {
    clearError();
    setStatus("sending");
    const { error } = await authClient.sendVerificationEmail({ email });
    if (error) showError(error);
    setStatus(error ? "idle" : "sent");
  };

  return (
    <AuthCard
      icon={<MailCheck />}
      title={t("title")}
      intro={t.rich("body", {
        email,
        strong: (text) => (
          <strong dir="ltr" className="break-all text-foreground">
            {text}
          </strong>
        ),
      })}
    >
      <div className="flex justify-center">
        <StepIndicator step={2} />
      </div>
      {error && <AuthAlert>{error}</AuthAlert>}
      {status === "sent" && <AuthAlert tone="success">{t("resent")}</AuthAlert>}
      <div className="flex flex-col gap-2.5">
        <Button asChild size="lg">
          <Link href={ROUTES.signIn}>{t("signIn")}</Link>
        </Button>
        <SubmitButton
          type="button"
          variant="outline"
          isSending={status === "sending"}
          onClick={resend}
        >
          {t("resend")}
        </SubmitButton>
      </div>
    </AuthCard>
  );
}
