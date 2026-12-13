"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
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
import { codeSchema, passwordSchema } from "~/schemas/auth";

type Secrets = { totpURI: string; backupCodes: string[] };

const QR_SIZE_PX = 184;

/** Password, then the QR code, then the backup codes. */
export function TwoStepSetup({ nextPath }: { nextPath: string }) {
  const [secrets, setSecrets] = useState<Secrets | null>(null);
  const [isOn, setIsOn] = useState(false);

  if (!secrets) return <PasswordStep onDone={setSecrets} />;
  if (!isOn)
    return <ScanStep uri={secrets.totpURI} onDone={() => setIsOn(true)} />;
  return <BackupCodesStep codes={secrets.backupCodes} nextPath={nextPath} />;
}

function PasswordStep({ onDone }: { onDone: (secrets: Secrets) => void }) {
  const t = useTranslations("auth");
  const { error, showError, clearError } = useAuthError();
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "" },
  });

  const submit = handleSubmit(async (values) => {
    clearError();
    const { data, error } = await authClient.twoFactor.enable(values);
    if (error) showError(error);
    else if ("totpURI" in data) onDone(data);
  });

  return (
    <AuthCard
      icon={<ShieldCheck />}
      title={t("setup.title")}
      intro={t("setup.passwordIntro")}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {error && <AuthAlert>{error}</AuthAlert>}
        <TextField
          control={control}
          name="password"
          type="password"
          autoComplete="current-password"
          isLatin
          label={t("fields.password.label")}
          error={t("fields.password.error")}
        />
        <SubmitButton isSending={isSubmitting}>
          {t("setup.continue")}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}

function ScanStep({ uri, onDone }: { uri: string; onDone: () => void }) {
  const t = useTranslations("auth");
  const { error, showError, clearError } = useAuthError();
  const {
    control,
    handleSubmit,
    resetField,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });
  const key = new URL(uri).searchParams.get("secret");

  const submit = handleSubmit(async (values) => {
    clearError();
    const { error } = await authClient.twoFactor.verifyTotp(values);
    if (!error) return onDone();
    showError(error, CODE_ERRORS);
    resetField("code");
  });

  return (
    <AuthCard
      icon={<Smartphone />}
      title={t("setup.title")}
      intro={t("setup.scanIntro")}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="rounded-lg border bg-white p-4">
          <QRCodeSVG value={uri} size={QR_SIZE_PX} title={t("setup.qr")} />
        </div>
        <p className="text-center text-sm text-muted-foreground">
          {t("setup.manual")}
          <code
            dir="ltr"
            className="mt-1 block font-mono font-bold break-all text-foreground select-all"
          >
            {key}
          </code>
        </p>
      </div>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5.5">
        {error && <AuthAlert>{error}</AuthAlert>}
        <CodeField control={control} />
        <SubmitButton isSending={isSubmitting}>
          {t("setup.turnOn")}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}

function BackupCodesStep({
  codes,
  nextPath,
}: {
  codes: string[];
  nextPath: string;
}) {
  const t = useTranslations("auth.setup");
  const router = useRouter();
  const [isCopied, setIsCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(codes.join("\n"));
    setIsCopied(true);
  };

  return (
    <AuthCard icon={<KeyRound />} title={t("doneTitle")} intro={t("doneIntro")}>
      <ul
        dir="ltr"
        className="grid grid-cols-2 gap-2 rounded-lg bg-sand p-5 text-center font-mono"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-col gap-2.5">
        <Button variant="outline" size="lg" onClick={copy}>
          <span aria-live="polite">{t(isCopied ? "copied" : "copy")}</span>
        </Button>
        <Button size="lg" onClick={() => router.replace(nextPath)}>
          {t("finish")}
        </Button>
      </div>
    </AuthCard>
  );
}
