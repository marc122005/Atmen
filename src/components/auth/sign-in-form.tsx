"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Fingerprint, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useAuthError } from "~/components/auth/use-auth-error";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { authClient } from "~/lib/auth-client";
import { ACCOUNT_TYPE_HEADER } from "~/lib/constants";
import { takeReturnPath } from "~/lib/return-path";
import { ROUTES } from "~/lib/routes";
import { type AccountType, signInSchema } from "~/schemas/auth";

const LINK =
  "inline-flex min-h-11 items-center rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export function SignInForm({ accountType }: { accountType: AccountType }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const { error, showError, clearError } = useAuthError();
  // Stays true while the next page loads.
  const [isSending, setIsSending] = useState(false);
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });

  // What went wrong as one kind of account says nothing about another.
  useEffect(clearError, [accountType, clearError]);

  // The server compares this with the real one, so it can't be used to get into another kind of account.
  const asChosen = { headers: { [ACCOUNT_TYPE_HEADER]: accountType } };

  const enter = () => {
    router.replace(takeReturnPath() ?? ROUTES.start);
    router.refresh();
  };

  const submit = handleSubmit(async (values) => {
    clearError();
    setIsSending(true);
    const result = await authClient.signIn.email(values, asChosen);
    if (result.error) {
      showError(result.error);
      setIsSending(false);
    } else if ("twoFactorRedirect" in result.data) {
      router.push(ROUTES.twoStep);
    } else enter();
  });

  const usePasskey = async () => {
    clearError();
    setIsSending(true);
    const { error } = await authClient.signIn.passkey({
      fetchOptions: asChosen,
    });
    if (!error) return enter();
    setIsSending(false);
    const code = "code" in error ? error.code : undefined;
    // Closing the browser's own window is not an error.
    if (code !== "AUTH_CANCELLED")
      showError(
        { code, message: error.message },
        { SIGN_IN_FAILED: "PASSKEY_FAILED" },
      );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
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
      <TextField
        control={control}
        name="password"
        type="password"
        autoComplete="current-password"
        isLatin
        label={t("fields.password.label")}
        error={t("fields.password.error")}
        action={
          <Link
            href={ROUTES.forgotPassword}
            className={`${LINK} -mt-4 -mb-2 pt-2 text-sm`}
          >
            {t("signIn.forgot")}
          </Link>
        }
      />
      <Controller
        control={control}
        name="rememberMe"
        render={({ field: { value, onChange, ...field } }) => (
          <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 px-1 text-sm text-muted-foreground">
            <Checkbox
              {...field}
              checked={value}
              onCheckedChange={(checked) => onChange(checked === true)}
            />
            {t("signIn.rememberMe")}
          </label>
        )}
      />
      <div className="flex flex-wrap gap-2.5">
        <SubmitButton isSending={isSending} className="grow">
          {t(`signIn.submit.${accountType}`)}
        </SubmitButton>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={isSending}
          onClick={usePasskey}
        >
          <Fingerprint aria-hidden />
          {t("signIn.passkey")}
        </Button>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {t("signIn.new")}{" "}
        <Link href={ROUTES.signUp} className={LINK}>
          {t("signIn.create")}
        </Link>
      </p>
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <LockKeyhole aria-hidden className="size-3.5" />
        {t("signIn.protected")}
      </p>
    </form>
  );
}
