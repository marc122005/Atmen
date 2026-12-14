"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { createAdminSchema } from "~/schemas/admin-user";
import { useTRPC } from "~/trpc/react";

export function AddAdmin({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useTranslations("adminUsers");
  const tFields = useTranslations("auth.fields");
  const trpc = useTRPC();
  const create = useMutation(
    trpc.adminUser.createAdmin.mutationOptions({ onSuccess: onAdded }),
  );
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(createAdminSchema),
    defaultValues: { name: "", email: "" },
  });
  return (
    <RecordSheet
      title={t("add.title")}
      description={t("add.body")}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit((admin) => create.mutate(admin))}
        className="flex flex-col gap-5"
      >
        <TextField
          control={control}
          name="name"
          autoComplete="off"
          maxLength={100}
          label={t("columns.name")}
          error={t("add.nameError")}
        />
        <TextField
          control={control}
          name="email"
          type="email"
          autoComplete="off"
          isLatin
          label={tFields("email.label")}
          error={tFields("email.error")}
        />
        {create.isError && (
          <AuthAlert>
            {t(
              create.error.message === "EMAIL_TAKEN"
                ? "add.emailTaken"
                : "failed",
            )}
          </AuthAlert>
        )}
        <SubmitButton isSending={create.isPending}>
          {t("add.submit")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
