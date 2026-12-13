"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useAuthError } from "~/components/auth/use-auth-error";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { authClient } from "~/lib/auth-client";
import { passwordSchema } from "~/schemas/auth";

type Props = { onClose: () => void; onDone: () => Promise<void> };

/** Asks for the password, so nobody can do this on a phone that was left open. */
export function TurnOffTwoStep({
  isOpen,
  ...props
}: Props & { isOpen: boolean }) {
  const t = useTranslations("settings.security.turnOff");
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <PasswordForm {...props} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PasswordForm({ onClose, onDone }: Props) {
  const t = useTranslations();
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
    const { error } = await authClient.twoFactor.disable(values);
    if (error) return showError(error);
    await onDone();
    onClose();
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {error && <AuthAlert>{error}</AuthAlert>}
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
        <AlertDialogCancel disabled={isSubmitting}>
          {t("settings.cancel")}
        </AlertDialogCancel>
        <SubmitButton
          size="default"
          variant="destructive"
          isSending={isSubmitting}
        >
          {t("settings.security.turnOff.confirm")}
        </SubmitButton>
      </AlertDialogFooter>
    </form>
  );
}
