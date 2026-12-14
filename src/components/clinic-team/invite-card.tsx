"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { SettingsCard } from "~/components/settings/settings-card";
import { ATTEMPT_WINDOW_MINUTES, INVITATION_DAYS } from "~/lib/constants";
import {
  INVITED_ROLES,
  type MemberInvitation,
  memberInvitationSchema,
} from "~/schemas/clinic-member";
import { useTRPC } from "~/trpc/react";

export function InviteCard({ onSent }: { onSent: () => Promise<void> }) {
  const t = useTranslations("clinicTeam");
  const trpc = useTRPC();
  const invite = useMutation(trpc.clinicTeam.invite.mutationOptions());
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, handleSubmit, reset, formState } = useForm<
    z.input<typeof memberInvitationSchema>,
    unknown,
    MemberInvitation
  >({
    resolver: zodResolver(memberInvitationSchema),
    defaultValues: { email: "", memberRole: "DOCTOR" },
  });

  const submit = handleSubmit(async (values) => {
    setSentTo(null);
    try {
      await invite.mutateAsync(values);
    } catch {
      return; // Shown below, from `invite.error`.
    }
    setSentTo(values.email);
    reset({ email: "", memberRole: values.memberRole });
    await onSent();
  });

  const getError = (message: string) => {
    if (message === "ALREADY_MEMBER") return t("invite.alreadyMember");
    if (message === "TOO_MANY_ATTEMPTS")
      return t("invite.tooMany", { minutes: ATTEMPT_WINDOW_MINUTES });
    return t("invite.failed");
  };

  return (
    <SettingsCard title={t("invite.title")}>
      <p className="text-sm text-muted-foreground">
        {t("invite.body", { days: INVITATION_DAYS })}
      </p>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          control={control}
          name="email"
          type="email"
          isLatin
          label={t("invite.email")}
          error={t("invite.emailError")}
        />
        <SelectField
          control={control}
          name="memberRole"
          label={t("invite.as")}
          error={t("invite.failed")}
          choices={INVITED_ROLES.map((role) => [role, t(`roles.${role}`)])}
        />
        {invite.isError && !formState.isSubmitting && (
          <AuthAlert>{getError(invite.error.message)}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("invite.send")}
        </SubmitButton>
        <p
          role="status"
          className="text-sm break-words text-primary empty:hidden"
        >
          {sentTo && t("invite.sent", { email: sentTo })}
        </p>
      </form>
    </SettingsCard>
  );
}
