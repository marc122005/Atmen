"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField } from "~/components/forms/form-field";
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
import { Textarea } from "~/components/ui/textarea";
import { declineVisitSchema } from "~/schemas/visit";

const formSchema = declineVisitSchema.pick({ reason: true });

/** The patient reads the reason, so it can't be left out. */
export function DeclineDialog({
  name,
  failed,
  isSending,
  onConfirm,
  onClose,
}: {
  name: string;
  failed: string | null;
  isSending: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { reason: "" },
  });
  return (
    <AlertDialog open onOpenChange={(open) => !open && !isSending && onClose()}>
      <AlertDialogContent>
        <form
          noValidate
          onSubmit={handleSubmit(({ reason }) => onConfirm(reason))}
          className="grid gap-4"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("requests.decline.title", { name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("requests.decline.body")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormField
            control={control}
            name="reason"
            label={t("requests.decline.reason")}
            error={t("requests.decline.reasonError")}
          >
            {({ field, a11y }) => <Textarea {...field} {...a11y} />}
          </FormField>
          {failed && !isSending && <AuthAlert>{failed}</AuthAlert>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSending}>
              {t("settings.cancel")}
            </AlertDialogCancel>
            <SubmitButton
              size="default"
              variant="destructive"
              isSending={isSending}
            >
              {t("requests.decline.confirm")}
            </SubmitButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
