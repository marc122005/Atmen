import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { type Slot, useSlotTime } from "~/components/booking/use-slots";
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

/** Says which time it will be, because the patient isn't asked first. */
export function MoveUpDialog({
  name,
  slot,
  failed,
  isSending,
  onConfirm,
  onClose,
}: {
  name: string;
  slot: Slot;
  failed: string | null;
  isSending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const getTime = useSlotTime();
  return (
    <AlertDialog open onOpenChange={(open) => !open && !isSending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("requests.moveUp.title", { name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("requests.moveUp.body", { when: getTime(slot) })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failed && !isSending && <AuthAlert>{failed}</AuthAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSending}>
            {t("settings.cancel")}
          </AlertDialogCancel>
          <SubmitButton
            type="button"
            size="default"
            isSending={isSending}
            onClick={onConfirm}
          >
            {t("requests.moveUp.confirm")}
          </SubmitButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
