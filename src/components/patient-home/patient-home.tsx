"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { RequestCard } from "~/components/access/request-card";
import { AuthAlert } from "~/components/auth/auth-alert";
import {
  LabFlagBadge,
  RECORD_ICONS,
  RecordBadge,
} from "~/components/records/record-type";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { type PatientVisit, VisitRow } from "~/components/visits/visit-row";
import { formatDate, formatShortDay, formatTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { getLabValue, getTypeName } from "~/lib/record-facts";
import { ROUTES } from "~/lib/routes";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

const RECORDS_SHOWN = 4;
const VISITS_SHOWN = 3;

type Home = RouterOutputs["patient"]["home"];

export function PatientHome() {
  const t = useTranslations("patientHome");
  const trpc = useTRPC();
  const home = useQuery(trpc.patient.home.queryOptions());
  const consents = useQuery(trpc.consent.list.queryOptions());
  const visits = useQuery(
    trpc.visit.list.queryOptions(
      { when: "upcoming", limit: VISITS_SHOWN },
      // The doctor may have answered since the patient last looked.
      { staleTime: 0 },
    ),
  );

  return (
    <>
      {home.data && home.data.allergies.length > 0 && (
        <AllergyAlert names={home.data.allergies} />
      )}
      <Tiles
        home={home.data ?? (home.isError ? null : undefined)}
        visit={
          visits.data
            ? (visits.data.items[0] ?? "none")
            : visits.isError
              ? null
              : undefined
        }
        requestCount={
          consents.data?.requests.length ??
          (consents.isError ? null : undefined)
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1.66fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <SettingsCard
            title={t("visits")}
            badge={
              <MoreLink href={PORTALS.patient.book}>{t("bookNew")}</MoreLink>
            }
          >
            {!visits.data ? (
              <CardPlaceholder
                rows={2}
                isError={visits.isError}
                onRetry={() => void visits.refetch()}
              />
            ) : visits.data.items.length ? (
              <ul className="flex flex-col divide-y">
                {visits.data.items.map((visit) => (
                  <VisitRow key={visit.id} visit={visit} />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{t("visitsBody")}</p>
            )}
            <Button asChild variant="outline" className="self-start">
              <Link href={ROUTES.visits}>{t("allVisits")}</Link>
            </Button>
          </SettingsCard>
          {!home.data ? (
            <SettingsCard title={t("results")}>
              <CardPlaceholder
                rows={3}
                isError={home.isError}
                onRetry={() => void home.refetch()}
              />
            </SettingsCard>
          ) : (
            home.data.results.length > 0 && (
              <LatestResults results={home.data.results} />
            )
          )}
          <LatestRecords />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Requests query={consents} />
          <Card className="gap-3 px-5.5">
            <div className="flex items-center gap-2">
              <Sparkles aria-hidden className="size-4.5 text-primary" />
              <h2 className="text-lg">{t("ai.title")}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{t("ai.body")}</p>
            <Button asChild variant="outline" className="self-start">
              <Link href={PORTALS.patient.aiAssistant}>{t("ai.ask")}</Link>
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}

function MoreLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="px-2 font-bold text-primary"
    >
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function AllergyAlert({ names }: { names: string[] }) {
  const t = useTranslations("patientHome");
  const format = useFormatter();
  return (
    <section className="flex items-start gap-3 rounded-xl border border-destructive-border bg-destructive-soft px-4.5 py-3.5 text-[0.9375rem] text-destructive">
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p className="min-w-0 break-words">
        {t.rich("allergy", {
          names: format.list(names.map((name) => `⁨${name}⁩`)),
          b: (text) => <strong>{text}</strong>,
        })}
      </p>
    </section>
  );
}

/** Each of them is undefined while loading, and null when that failed. */
function Tiles({
  home,
  visit,
  requestCount,
}: {
  home: Home | null | undefined;
  visit: PatientVisit | "none" | null | undefined;
  requestCount: number | null | undefined;
}) {
  const t = useTranslations("patientHome");
  const tRecords = useTranslations("records");
  const tFlags = useTranslations("records.flag");
  const locale = useLocale();
  const format = useFormatter();
  const result = home?.results[0];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        name={t("nextVisit")}
        value={
          visit &&
          (visit === "none"
            ? t("noVisit")
            : formatShortDay(visit.startsAt, locale))
        }
        detail={
          visit && visit !== "none"
            ? `${tRecords("doctor", { name: visit.doctorName })} · ${formatTime(visit.startsAt, locale)}`
            : t("noVisitDetail")
        }
      />
      <Tile
        name={result ? <bdi>{result.testName}</bdi> : t("lastResult")}
        value={
          home &&
          (result ? <bdi dir="ltr">{getLabValue(result)}</bdi> : t("noResult"))
        }
        detail={
          result
            ? `${tFlags(result.flag)} · ${formatDate(result.occurredAt, locale)}`
            : t("noResultDetail")
        }
      />
      <Tile
        name={t("waiting")}
        value={requestCount}
        detail={t("waitingDetail", { count: requestCount ?? 0 })}
        isUrgent={Boolean(requestCount)}
      />
      <Tile
        name={t("medicines")}
        value={home && t("active", { count: home.medicines.length })}
        detail={
          home?.medicines.length
            ? format.list(home.medicines.map((name) => `⁨${name}⁩`))
            : t("noMedicines")
        }
      />
    </dl>
  );
}

function Tile({
  name,
  value,
  detail,
  isUrgent = false,
}: {
  name: React.ReactNode;
  value: React.ReactNode;
  detail: string;
  isUrgent?: boolean;
}) {
  return (
    <Card className="gap-1 px-5 py-4.5">
      <dt className="truncate text-[0.8125rem] text-muted-foreground">
        {name}
      </dt>
      {value === undefined ? (
        <dd>
          <Skeleton className="h-14" />
        </dd>
      ) : (
        <>
          <dd
            className={cn(
              "text-3xl font-bold tracking-tight break-words text-primary",
              isUrgent && "text-terracotta",
            )}
          >
            {value ?? "—"}
          </dd>
          <dd className="line-clamp-2 text-[0.8125rem] text-muted-foreground">
            {value !== null && detail}
          </dd>
        </>
      )}
    </Card>
  );
}

function LatestResults({ results }: Pick<Home, "results">) {
  const t = useTranslations("patientHome");
  return (
    <SettingsCard
      title={t("results")}
      badge={
        <MoreLink href={PORTALS.patient.medicalHistory}>
          {t("history")}
        </MoreLink>
      }
    >
      <ul className="flex flex-col divide-y">
        {results.map((result) => (
          <li
            key={result.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0"
          >
            <bdi className="min-w-0 break-words">{result.testName}</bdi>
            <span className="flex items-center gap-3">
              <bdi dir="ltr" className="font-bold">
                {getLabValue(result)}
              </bdi>
              <LabFlagBadge flag={result.flag} />
            </span>
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}

function LatestRecords() {
  const t = useTranslations("patientHome");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.medicalRecord.list.queryOptions({ limit: RECORDS_SHOWN }),
  );
  return (
    <SettingsCard
      title={t("records")}
      badge={
        <MoreLink href={PORTALS.patient.medicalHistory}>
          {t("history")}
        </MoreLink>
      }
    >
      {!data ? (
        <CardPlaceholder
          rows={RECORDS_SHOWN}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.items.length ? (
        <ul className="flex flex-col divide-y">
          {data.items.map((record) => {
            const Icon = RECORD_ICONS[record.type];
            return (
              <li
                key={record.id}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-sage text-primary">
                  <Icon aria-hidden className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.9375rem] font-bold break-words">
                    <bdi>{record.title}</bdi>
                  </p>
                  <p className="text-[0.8125rem] text-muted-foreground">
                    {formatDate(record.occurredAt, locale)} ·{" "}
                    {getTypeName(tRecords, record.type, record.doctorName)}
                  </p>
                </div>
                <RecordBadge record={record} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{tRecords("empty.body")}</p>
      )}
    </SettingsCard>
  );
}

/** The oldest request, to answer right here. The others are on the access page. */
function Requests({
  query: { data, isError, refetch },
}: {
  query: {
    data?: RouterOutputs["consent"]["list"];
    isError: boolean;
    refetch: () => Promise<unknown>;
  };
}) {
  const t = useTranslations("patientHome");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: trpc.consent.pathKey() });
  if (!data)
    return (
      <SettingsCard title={t("waiting")}>
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      </SettingsCard>
    );
  const [request, ...others] = data.requests;
  return (
    <>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {request && (
        <RequestCard
          key={request.id}
          request={request}
          reload={reload}
          onDone={setDone}
        />
      )}
      {others.length > 0 && (
        <Button asChild variant="outline">
          <Link href={PORTALS.patient.access}>
            {t("moreRequests", { count: others.length })}
          </Link>
        </Button>
      )}
    </>
  );
}
