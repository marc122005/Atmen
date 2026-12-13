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

/** Asks first, for what can't be undone (UI-12). */
export function ConfirmDialog({
  title,
  body,
  confirm,
  failed,
  isSending,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  confirm: string;
  /** What went wrong the last time. */
  failed: string | null;
  isSending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("settings");
  return (
    <AlertDialog open onOpenChange={(open) => !open && !isSending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && !isSending && <AuthAlert>{failed}</AuthAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSending}>
            {t("cancel")}
          </AlertDialogCancel>
          <SubmitButton
            type="button"
            size="default"
            variant="destructive"
            isSending={isSending}
            onClick={onConfirm}
          >
            {confirm}
          </SubmitButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
