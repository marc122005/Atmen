"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { Tile } from "~/components/charts/tile";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { formatDateTime, formatNumber } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { useTRPC } from "~/trpc/react";

const RECENT = 6;

export function OverviewNumbers() {
  const t = useTranslations("adminPlatform.overview");
  const locale = useLocale();
  const trpc = useTRPC();
  const { data, isError } = useQuery(
    trpc.adminPlatform.overview.queryOptions(undefined, { staleTime: 0 }),
  );
  const show = (value: number | undefined) =>
    value === undefined
      ? isError
        ? null
        : undefined
      : formatNumber(value, locale);
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        name={t("patients")}
        value={show(data?.patients)}
        detail={t("newPatients", { count: data?.newPatients ?? 0 })}
      />
      <Tile
        name={t("doctors")}
        value={show(data?.doctors)}
        detail={t("waiting", { count: data?.waitingDoctors ?? 0 })}
        isUrgent={!!data?.waitingDoctors}
      />
      <Tile
        name={t("clinics")}
        value={show(data?.clinics)}
        detail={t("waiting", { count: data?.waitingClinics ?? 0 })}
        isUrgent={!!data?.waitingClinics}
      />
      <Tile
        name={t("sessions")}
        value={show(data?.sessions)}
        detail={t("team", {
          clinicTeam: data?.clinicTeam ?? 0,
          admins: data?.admins ?? 0,
        })}
      />
    </dl>
  );
}

/** Only what is really measured. */
export function HealthCard() {
  const t = useTranslations("adminPlatform.health");
  const locale = useLocale();
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.adminPlatform.health.queryOptions(),
  );
  const { uptime, errors } = data ?? {};
  return (
    <SettingsCard title={t("title")}>
      {!data ? (
        <CardPlaceholder
          rows={3}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <SettingRow title={t("database")}>
            <Badge variant={data.isDatabaseUp ? "default" : "destructive"}>
              {t(data.isDatabaseUp ? "working" : "down")}
            </Badge>
          </SettingRow>
          <SettingRow
            title={t("uptime")}
            detail={
              uptime &&
              uptime !== "failed" &&
              uptime.averageMs !== null &&
              t("speed", { ms: uptime.averageMs })
            }
          >
            <Measured value={uptime}>
              {uptime &&
                uptime !== "failed" &&
                `${formatNumber(uptime.percentage, locale)}%`}
            </Measured>
          </SettingRow>
          <SettingRow title={t("errors")}>
            <Measured value={errors}>
              {typeof errors === "number" && formatNumber(errors, locale)}
            </Measured>
          </SettingRow>
        </>
      )}
    </SettingsCard>
  );
}

function Measured({
  value,
  children,
}: {
  value: unknown;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminPlatform.health");
  if (value === null || value === undefined)
    return <Badge variant="secondary">{t("notConnected")}</Badge>;
  if (value === "failed")
    return <Badge variant="warning">{t("noAnswer")}</Badge>;
  return <span className="shrink-0 font-bold">{children}</span>;
}

/** The last things admins did. */
export function RecentCard() {
  const t = useTranslations("adminPlatform.recent");
  const tLog = useTranslations("adminAudit.log");
  const locale = useLocale();
  const trpc = useTRPC();
  const { data, isError, refetch } = useInfiniteQuery(
    trpc.adminAudit.list.infiniteQueryOptions(
      { group: "ADMIN", limit: RECENT },
      { getNextPageParam: () => null, staleTime: 0 },
    ),
  );
  const entries = data?.pages[0]?.items;
  return (
    <SettingsCard title={t("title")}>
      {!entries ? (
        <CardPlaceholder
          rows={RECENT}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : entries.length ? (
        <ul className="flex flex-col divide-y">
          {entries.map(({ id, actorName, wasSignedIn, action, createdAt }) => (
            <li
              key={id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
            >
              <span className="min-w-0 break-words">
                <b>
                  <bdi>
                    {actorName ??
                      tLog(wasSignedIn ? "deletedAccount" : "unknown")}
                  </bdi>
                </b>
                {" · "}
                {tLog(`action.${action}`)}
              </span>
              <span className="text-muted-foreground">
                {formatDateTime(createdAt, locale)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
      <Link
        href={PORTALS.admin.aiSafety}
        className="inline-flex min-h-11 items-center self-start font-semibold text-primary underline-offset-4 hover:underline"
      >
        {t("all")}
      </Link>
    </SettingsCard>
  );
}
