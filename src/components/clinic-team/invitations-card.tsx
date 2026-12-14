"use client";

import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import type { Team } from "~/components/clinic-team/team-screen";
import { SettingRow, SettingsCard } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatDate } from "~/lib/format";
import { useTRPC } from "~/trpc/react";

/** Invitations that nobody has answered yet. */
export function InvitationsCard({
  invitations,
  onChanged,
}: {
  invitations: Team["invitations"];
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("clinicTeam");
  const locale = useLocale();
  const trpc = useTRPC();
  const cancel = useMutation(
    trpc.clinicTeam.cancelInvitation.mutationOptions({ onSuccess: onChanged }),
  );
  if (!invitations.length) return null;
  return (
    <SettingsCard title={t("invitations.title")}>
      {cancel.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
        {invitations.map(({ id, email, memberRole, expiresAt }) => (
          <li key={id}>
            <SettingRow
              title={<bdi className="break-all">{email}</bdi>}
              detail={`${t(`roles.${memberRole}`)} · ${t("invitations.until", {
                date: formatDate(expiresAt, locale),
              })}`}
            >
              <Button
                variant="outline"
                disabled={cancel.isPending}
                aria-label={t("invitations.cancelOne", { email })}
                onClick={() => cancel.mutate({ invitationId: id })}
              >
                {t("invitations.cancel")}
              </Button>
            </SettingRow>
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}
