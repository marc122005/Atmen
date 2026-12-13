"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { AuthCard } from "~/components/auth/auth-shell";
import { CodeField } from "~/components/auth/code-field";
import { CODE_ERRORS, useAuthError } from "~/components/auth/use-auth-error";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { takeReturnPath } from "~/lib/return-path";
import { ROUTES } from "~/lib/routes";
import { backupCodeSchema, codeSchema } from "~/schemas/auth";

type Method = "app" | "backup";

/** The second step of signing in. */
export function TwoStepForm() {
  const t = useTranslations("auth.twoStep");
  const [method, setMethod] = useState<Method>("app");
  const isApp = method === "app";

  return (
    <AuthCard
      icon={<Smartphone />}
      title={t("title")}
      intro={t(isApp ? "intro" : "backupIntro")}
    >
      <CodeForm key={method} method={method} />
      <div className="flex flex-col items-center gap-1 border-t pt-4">
        <Button
          variant="link"
          onClick={() => setMethod(isApp ? "backup" : "app")}
        >
          {t(isApp ? "useBackup" : "useApp")}
        </Button>
        <Button asChild variant="ghost">
          <Link href={ROUTES.signIn}>{t("restart")}</Link>
        </Button>
      </div>
    </AuthCard>
  );
}

function CodeForm({ method }: { method: Method }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const { error, showError, clearError } = useAuthError();
  const [isSending, setIsSending] = useState(false);
  const isApp = method === "app";
  const { control, handleSubmit, resetField } = useForm({
    resolver: zodResolver(isApp ? codeSchema : backupCodeSchema),
    defaultValues: { code: "" },
  });

  const submit = handleSubmit(async ({ code }) => {
    clearError();
    setIsSending(true);
    const { error } = await (isApp
      ? authClient.twoFactor.verifyTotp({ code })
      : authClient.twoFactor.verifyBackupCode({ code }));
    if (error) {
      showError(error, CODE_ERRORS);
      resetField("code");
      setIsSending(false);
      return;
    }
    router.replace(takeReturnPath() ?? ROUTES.start);
    router.refresh();
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5.5">
      {error && <AuthAlert>{error}</AuthAlert>}
      {isApp ? (
        <CodeField control={control} />
      ) : (
        <TextField
          control={control}
          name="code"
          autoComplete="off"
          autoFocus
          isLatin
          label={t("fields.backupCode.label")}
          error={t("fields.backupCode.error")}
        />
      )}
      <SubmitButton isSending={isSending}>{t("twoStep.submit")}</SubmitButton>
    </form>
  );
}
