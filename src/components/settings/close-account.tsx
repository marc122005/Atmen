"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { SettingRow } from "~/components/settings/settings-card";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { leaveClosedAccount } from "~/lib/sign-out";
import { passwordSchema } from "~/schemas/auth";
import { useTRPC } from "~/trpc/react";

const EFFECTS = ["signedOut", "visits", "sharing", "kept"] as const;

/** Closing the account (PRIV-07). Says what happens first, and asks for the password. */
export function CloseAccountRow() {
  const t = useTranslations("settings.privacy.close");
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <SettingRow title={t("title")} detail={t("detail")}>
        <Button variant="destructive" onClick={() => setIsOpen(true)}>
          {t("start")}
        </Button>
      </SettingRow>
      <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ask")}</AlertDialogTitle>
            <AlertDialogDescription>{t("body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm">
            {EFFECTS.map((effect) => (
              <li key={effect}>{t(`effects.${effect}`)}</li>
            ))}
          </ul>
          <CloseForm />
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function CloseForm() {
  const t = useTranslations();
  const trpc = useTRPC();
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "" },
  });
  const { mutate, isPending, isSuccess, error } = useMutation(
    trpc.patient.closeAccount.mutationOptions({
      onSuccess: () => leaveClosedAccount(),
    }),
  );
  const problem =
    error?.message === "INVALID_PASSWORD"
      ? t("auth.errors.INVALID_PASSWORD")
      : error?.message === "TOO_MANY_ATTEMPTS"
        ? t("settings.privacy.close.tooMany")
        : error && t("settings.privacy.close.failed");
  const isBusy = isPending || isSuccess;

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => mutate(values))}
      className="flex flex-col gap-5"
    >
      {problem && !isBusy && <AuthAlert>{problem}</AuthAlert>}
      <TextField
        control={control}
        name="password"
        type="password"
        autoComplete="current-password"
        isLatin
        label={t("auth.fields.password.label")}
        error={t("auth.fields.password.error")}
      />
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isBusy}>
          {t("settings.cancel")}
        </AlertDialogCancel>
        <SubmitButton size="default" variant="destructive" isSending={isBusy}>
          {t("settings.privacy.close.confirm")}
        </SubmitButton>
      </AlertDialogFooter>
    </form>
  );
}
