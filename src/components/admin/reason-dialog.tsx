"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Textarea } from "~/components/ui/textarea";
import { reasonFormSchema } from "~/schemas/admin-verification";

/** Something serious that needs a written reason. */
export function ReasonDialog({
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
  failed: string | null;
  isSending: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminReason");
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(reasonFormSchema),
    defaultValues: { reason: "" },
  });
  return (
    <RecordSheet title={title} description={body} onClose={onClose}>
      <form
        noValidate
        onSubmit={handleSubmit(({ reason }) => onConfirm(reason))}
        className="flex flex-col gap-5"
      >
        <FormField
          control={control}
          name="reason"
          label={t("label")}
          error={t("error")}
        >
          {({ field, a11y }) => (
            <Textarea {...field} {...a11y} rows={4} maxLength={500} />
          )}
        </FormField>
        {failed && <AuthAlert>{failed}</AuthAlert>}
        <SubmitButton isSending={isSending}>{confirm}</SubmitButton>
      </form>
    </RecordSheet>
  );
}
