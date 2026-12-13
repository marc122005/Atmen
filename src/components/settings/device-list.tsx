"use client";

import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SettingRow } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { getDeviceName } from "~/lib/device";
import { formatDateTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export function DeviceList({
  sessions,
  reload,
}: Pick<RouterOutputs["account"]["security"], "sessions"> & {
  reload: () => Promise<void>;
}) {
  const t = useTranslations("settings");
  const locale = useLocale();
  const trpc = useTRPC();
  const signOut = useMutation(
    trpc.account.signOutDevice.mutationOptions({ onSettled: reload }),
  );
  const signOutOthers = useMutation(
    trpc.account.signOutOtherDevices.mutationOptions({ onSettled: reload }),
  );
  const isBusy = signOut.isPending || signOutOthers.isPending;

  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        title={t("security.devices.title")}
        detail={t("security.devices.detail")}
      >
        {sessions.length > 1 && (
          <Button
            variant="destructive"
            size="sm"
            disabled={isBusy}
            onClick={() => signOutOthers.mutate()}
          >
            {t("security.devices.signOutOthers")}
          </Button>
        )}
      </SettingRow>
      {(signOut.isError || signOutOthers.isError) && (
        <AuthAlert>{t("saveFailed")}</AuthAlert>
      )}
      <ul className="flex flex-col gap-1">
        {sessions.map(({ id, userAgent, updatedAt, isCurrent }) => {
          const name =
            getDeviceName(userAgent) ?? t("security.devices.unknown");
          return (
            <li key={id}>
              <SettingRow
                title={<bdi>{name}</bdi>}
                detail={
                  isCurrent
                    ? t("security.devices.current")
                    : t("security.devices.lastUsed", {
                        date: formatDateTime(updatedAt, locale),
                      })
                }
              >
                {!isCurrent && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    aria-label={t("security.devices.signOutOne", { name })}
                    onClick={() => signOut.mutate({ sessionId: id })}
                  >
                    {t("security.devices.signOut")}
                  </Button>
                )}
              </SettingRow>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
