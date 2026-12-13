"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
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
import { useTRPC } from "~/trpc/react";

/** Asks first, because only the doctor can start again (UI-12). */
export function RevokeDialog({
  consentId,
  name,
  reload,
  onClose,
  onDone,
}: {
  consentId: string;
  name: string;
  reload: () => Promise<void>;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations();
  const trpc = useTRPC();
  const revoke = useMutation(
    trpc.consent.revoke.mutationOptions({
      onSuccess: () => {
        onDone(t("access.active.done", { name }));
        onClose();
      },
      onSettled: reload,
    }),
  );
  return (
    <AlertDialog
      open
      onOpenChange={(open) => !open && !revoke.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("access.revoke.title", { name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("access.revoke.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {revoke.isError && <AuthAlert>{t("access.revoke.failed")}</AuthAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={revoke.isPending}>
            {t("settings.cancel")}
          </AlertDialogCancel>
          <SubmitButton
            type="button"
            size="default"
            variant="destructive"
            isSending={revoke.isPending}
            onClick={() => revoke.mutate({ consentId })}
          >
            {t("access.revoke.confirm")}
          </SubmitButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
