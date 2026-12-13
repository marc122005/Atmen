"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  CardPlaceholder,
  ComingSoonRow,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { OPTIONAL_NOTIFICATIONS } from "~/schemas/notification";
import { useTRPC } from "~/trpc/react";

export function NotificationsCard() {
  const t = useTranslations("settings");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.notification.preferences.queryOptions());
  const save = useMutation(
    trpc.notification.setPreference.mutationOptions({
      // Still saving until the new state is here, so a switch never jumps back for a moment.
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.notification.preferences.queryFilter(),
        ),
    }),
  );

  return (
    <SettingsCard title={t("notifications.title")}>
      {query.data ? (
        <>
          {save.isError && <AuthAlert>{t("saveFailed")}</AuthAlert>}
          <div className="flex flex-col gap-3 divide-y *:not-last:pb-3">
            {OPTIONAL_NOTIFICATIONS.map((type) => (
              <SwitchRow
                key={type}
                title={t(`notifications.${type}.title`)}
                detail={t(`notifications.${type}.detail`)}
                checked={
                  save.isPending && save.variables.type === type
                    ? save.variables.enabled
                    : query.data[type]
                }
                disabled={save.isPending}
                onCheckedChange={(enabled) => save.mutate({ type, enabled })}
              />
            ))}
            <ComingSoonRow
              title={t("notifications.medicine.title")}
              detail={t("notifications.medicine.detail")}
            />
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">
            {t("notifications.alwaysOn")}
          </p>
        </>
      ) : (
        <CardPlaceholder
          rows={OPTIONAL_NOTIFICATIONS.length}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      )}
    </SettingsCard>
  );
}
