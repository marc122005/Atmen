"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { Tile } from "~/components/charts/tile";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { formatDateTime, formatNumber } from "~/lib/format";
import { useTRPC } from "~/trpc/react";

/** Rules that are in the code, so nobody can turn them off here. */
const RULES = ["twoStep", "attempts", "idle", "log"] as const;

export function SecurityScreen() {
  const t = useTranslations("adminPlatform.security");
  const tRoles = useTranslations("adminUsers.role");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: own } = authClient.useSession();
  const [ending, setEnding] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [isDone, setIsDone] = useState(false);
  const { data, isError, refetch } = useQuery(
    trpc.adminPlatform.security.queryOptions(undefined, { staleTime: 0 }),
  );
  const end = useMutation(
    trpc.adminUser.endSessions.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.adminPlatform.security.queryKey(),
        });
        setEnding(null);
        setIsDone(true);
      },
    }),
  );
  const show = (value: number | null | undefined) =>
    value === undefined
      ? isError
        ? null
        : undefined
      : // Null when the counter didn't answer.
        value === null
        ? null
        : formatNumber(value, locale);
  const placeholder = (rows: number) => (
    <CardPlaceholder
      rows={rows}
      isError={isError}
      onRetry={() => void refetch()}
    />
  );
  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-3">
        <Tile
          name={t("failedSignIns")}
          value={show(data?.failedSignIns)}
          detail={t("week")}
        />
        <Tile
          name={t("blocked")}
          value={show(data?.blockedAttempts)}
          detail={t("week")}
        />
        <Tile
          name={t("key")}
          value={data?.keyVersion ?? (isError ? null : undefined)}
          detail={t("keyDetail")}
        />
      </dl>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <SettingsCard title={t("adoption")}>
            {data
              ? data.twoStep.map(({ role, on, all }) => (
                  <SettingRow key={role} title={tRoles(role)}>
                    <Badge variant={on === all ? "default" : "warning"}>
                      {t("adopted", { on, all })}
                    </Badge>
                  </SettingRow>
                ))
              : placeholder(4)}
          </SettingsCard>
          <SettingsCard title={t("rulesTitle")}>
            {RULES.map((rule) => (
              <SettingRow
                key={rule}
                title={t(`rules.${rule}.title`)}
                detail={t(`rules.${rule}.detail`)}
              >
                <Badge>{t("alwaysOn")}</Badge>
              </SettingRow>
            ))}
          </SettingsCard>
        </div>
        <SettingsCard title={t("admins")}>
          {isDone && <AuthAlert tone="success">{t("ended")}</AuthAlert>}
          {data
            ? data.adminSessions.map((session) => (
                <SettingRow
                  key={session.id}
                  title={
                    <>
                      <bdi>{session.name}</bdi>
                      {session.accountId === own?.user.id && ` · ${t("you")}`}
                    </>
                  }
                  detail={[
                    session.ipAddress,
                    formatDateTime(session.updatedAt, locale),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {session.accountId !== own?.user.id && (
                    <Button
                      variant="destructive"
                      aria-label={t("endFor", { name: session.name })}
                      onClick={() => {
                        end.reset();
                        setIsDone(false);
                        setEnding({
                          id: session.accountId,
                          name: session.name,
                        });
                      }}
                    >
                      {t("end")}
                    </Button>
                  )}
                </SettingRow>
              ))
            : placeholder(3)}
        </SettingsCard>
      </div>
      {ending && (
        <ConfirmDialog
          title={t("endTitle", { name: ending.name })}
          body={t("endBody")}
          confirm={t("end")}
          failed={end.isError ? t("failed") : null}
          isSending={end.isPending}
          onConfirm={() => end.mutate({ accountId: ending.id })}
          onClose={() => setEnding(null)}
        />
      )}
    </>
  );
}
