"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { PORTALS } from "~/lib/portals";
import type { PlatformSettings } from "~/schemas/platform-settings";
import { useTRPC } from "~/trpc/react";

export function PlatformSettingsForm() {
  const t = useTranslations("adminPlatform.settings");
  const tSecurity = useTranslations("adminPlatform.security");
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [changes, setChanges] = useState<Partial<PlatformSettings>>({});
  const queryKey = trpc.adminPlatform.settings.queryKey();
  const { data, isError, refetch } = useQuery(
    trpc.adminPlatform.settings.queryOptions(undefined, { staleTime: 0 }),
  );
  const save = useMutation(
    trpc.adminPlatform.saveSettings.mutationOptions({
      onSuccess: (_data, saved) => {
        queryClient.setQueryData(queryKey, saved);
        setChanges({});
        router.refresh();
      },
    }),
  );
  const settings = data && { ...data, ...changes };
  const change = (next: Partial<PlatformSettings>) => {
    save.reset();
    setChanges({ ...changes, ...next });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (settings) save.mutate(settings);
      }}
      className="flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <SettingsCard title={t("signUps")}>
          {settings ? (
            <>
              <SwitchRow
                title={t("patientSignUp.title")}
                detail={t("patientSignUp.detail")}
                checked={settings.patientSignUp}
                disabled={save.isPending}
                onCheckedChange={(patientSignUp) => change({ patientSignUp })}
              />
              {(["doctors", "clinics"] as const).map((who) => (
                <SettingRow
                  key={who}
                  title={t(`${who}.title`)}
                  detail={t(`${who}.detail`)}
                >
                  <Badge>{tSecurity("alwaysOn")}</Badge>
                </SettingRow>
              ))}
            </>
          ) : (
            <CardPlaceholder
              rows={3}
              isError={isError}
              onRetry={() => void refetch()}
            />
          )}
        </SettingsCard>
        <div className="flex min-w-0 flex-col gap-5">
          <SettingsCard title={t("platform")}>
            {settings ? (
              <SwitchRow
                title={t("bookingsPaused.title")}
                detail={t("bookingsPaused.detail")}
                checked={settings.bookingsPaused}
                disabled={save.isPending}
                onCheckedChange={(bookingsPaused) => change({ bookingsPaused })}
              />
            ) : (
              <CardPlaceholder
                rows={1}
                isError={isError}
                onRetry={() => void refetch()}
              />
            )}
          </SettingsCard>
          <SettingsCard title={t("admins.title")}>
            <p className="text-sm text-muted-foreground">
              {t("admins.detail")}
            </p>
            <Link
              href={PORTALS.admin.users}
              className="inline-flex min-h-11 items-center self-start font-semibold text-primary underline-offset-4 hover:underline"
            >
              {t("admins.open")}
            </Link>
          </SettingsCard>
        </div>
      </div>
      {save.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      {save.isSuccess && <AuthAlert tone="success">{t("saved")}</AuthAlert>}
      <div className="flex">
        <SubmitButton
          isSending={save.isPending}
          disabled={save.isPending || !settings}
        >
          {t("save")}
        </SubmitButton>
      </div>
    </form>
  );
}
