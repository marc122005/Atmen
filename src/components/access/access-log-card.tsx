"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { useGranteeName } from "~/components/access/grantee";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { formatDateTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Entry = RouterOutputs["consent"]["accessLog"]["items"][number];

/** Who did what with the patient's file (AUDIT-06). */
export function AccessLogCard() {
  const t = useTranslations("access.log");
  const trpc = useTRPC();
  const query = useInfiniteQuery(
    trpc.consent.accessLog.infiniteQueryOptions(
      {},
      { getNextPageParam: ({ nextCursor }) => nextCursor },
    ),
  );
  const entries = query.data?.pages.flatMap(({ items }) => items);

  return (
    <SettingsCard
      title={t("title")}
      badge={
        <Badge variant="secondary">
          <Lock aria-hidden />
          {t("locked")}
        </Badge>
      }
    >
      {entries &&
        (entries.length ? (
          <ol className="flex flex-col gap-3 divide-y *:not-last:pb-3">
            {entries.map((entry) => (
              <LogRow key={entry.id} entry={entry} />
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground">{t("empty")}</p>
        ))}
      {!entries || query.isError ? (
        <CardPlaceholder
          rows={4}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      ) : (
        query.hasNextPage && (
          <Button
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t("more")}
          </Button>
        )
      )}
    </SettingsCard>
  );
}

function LogRow({ entry }: { entry: Entry }) {
  const locale = useLocale();
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
      <p className="min-w-0 flex-1 basis-56 text-sm break-words">
        <LogText entry={entry} />
      </p>
      <time
        dateTime={entry.createdAt.toISOString()}
        className="text-[0.8125rem] text-muted-foreground"
      >
        {formatDateTime(entry.createdAt, locale)}
      </time>
    </li>
  );
}

function LogText({ entry }: { entry: Entry }) {
  const t = useTranslations("access");
  const tRecords = useTranslations("records");
  const format = useFormatter();
  const getName = useGranteeName();
  const { action, actorRole, doctorName, grantee, scopes } = entry;

  const getActor = () => {
    if (doctorName) return tRecords("doctor", { name: doctorName });
    if (entry.relativeName) return entry.relativeName;
    if (actorRole === "ADMIN") return t("log.team");
    if (actorRole === "CLINIC_OWNER" || actorRole === "CLINIC_STAFF")
      return t("log.clinic");
    return t("log.someone");
  };
  const getKey = () => {
    if (entry.isFamilyLink && action === "CONSENT_GRANTED")
      return scopes.length ? "familyAllowed" : "familyCard";
    if (entry.isFamilyLink && !entry.isOwn) return "familyLeft";
    if (entry.isRefused)
      return entry.isEmergencyCard ? "refusedCard" : "refused";
    if (entry.isEmergencyCard && action === "RECORD_VIEWED")
      return "viewedCard";
    if (entry.isOwn && action === "RECORD_EXPORTED")
      return entry.isEmergencyCard ? "ownCard" : "ownExport";
    return action;
  };
  return t.rich(`log.${getKey()}`, {
    who: (chunks) => <bdi className="font-bold">{chunks}</bdi>,
    actor: getActor(),
    grantee:
      entry.familyGrantee ??
      getName({
        doctor: grantee?.doctor ?? null,
        clinic: grantee?.clinic ?? null,
      }),
    what: scopes.length
      ? format.list(scopes.map((scope) => t(`log.what.${scope}`)))
      : t("log.file"),
    duration: t("days", { count: entry.durationDays ?? 0 }),
  });
}
