"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import {
  type DoctorVisit,
  usePersonName,
  VisitDetails,
  VisitList,
} from "~/components/schedule/doctor-visit";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDate, formatShortDayTime } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { toCairo } from "~/lib/time";
import { useTRPC } from "~/trpc/react";

const REQUESTS_SHOWN = 3;

export function TodayScreen() {
  const t = useTranslations("today");
  const tRequests = useTranslations("requests");
  const trpc = useTRPC();
  const [openId, setOpenId] = useState<string | null>(null);
  const from = toCairo(new Date()).date;
  // Patients book and cancel all the time.
  const fresh = { staleTime: 0 };
  const schedule = useQuery(
    trpc.visit.schedule.queryOptions({ from, days: 1 }, fresh),
  );
  const requests = useQuery(trpc.visit.requests.queryOptions(undefined, fresh));
  const sharing = useQuery(trpc.doctor.sharing.queryOptions());

  // What still waits for an answer isn't a visit yet.
  const visits = schedule.data?.filter(({ status }) => status !== "REQUESTED");
  const videoCount =
    visits?.filter(({ visitType }) => visitType === "TELEHEALTH").length ?? 0;
  const inRoom = visits?.find(({ status }) => status === "IN_PROGRESS");
  const next = visits?.find(
    ({ status, startsAt }) => status === "CONFIRMED" && startsAt > new Date(),
  );
  const open = visits?.find(({ id }) => id === openId);
  const urgentCount =
    requests.data?.items.filter(({ urgency }) => urgency === "URGENT").length ??
    0;

  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-3">
        <Tile
          name={t("visits")}
          value={visits?.length ?? (schedule.isError ? null : undefined)}
          detail={t("visitsDetail", {
            clinic: (visits?.length ?? 0) - videoCount,
            video: videoCount,
          })}
        />
        <Tile
          name={t("requests")}
          value={requests.data?.total ?? (requests.isError ? null : undefined)}
          detail={t("requestsDetail", { count: urgentCount })}
          isUrgent={Boolean(requests.data?.total)}
        />
        <Tile
          name={t("sharing")}
          value={sharing.data?.total ?? (sharing.isError ? null : undefined)}
          detail={t("sharingDetail", {
            count: sharing.data?.expiringSoon ?? 0,
          })}
        />
      </dl>
      <div className="grid items-start gap-5 xl:grid-cols-[1.58fr_1fr]">
        <SettingsCard title={t("list")}>
          {!visits ? (
            <CardPlaceholder
              rows={4}
              isError={schedule.isError}
              onRetry={() => void schedule.refetch()}
            />
          ) : visits.length ? (
            <VisitList visits={visits} nextId={next?.id} onOpen={setOpenId} />
          ) : (
            <p className="text-muted-foreground">{t("empty")}</p>
          )}
        </SettingsCard>
        <div className="flex min-w-0 flex-col gap-5">
          {inRoom && (
            <NowInRoom visit={inRoom} onOpen={() => setOpenId(inRoom.id)} />
          )}
          <SettingsCard
            title={t("newRequests")}
            badge={
              <Button asChild variant="ghost" size="sm" className="px-2">
                <Link
                  href={PORTALS.doctor.requests}
                  className="font-bold text-primary"
                >
                  {t("seeAll")}
                </Link>
              </Button>
            }
          >
            {!requests.data ? (
              <CardPlaceholder
                rows={2}
                isError={requests.isError}
                onRetry={() => void requests.refetch()}
              />
            ) : requests.data.items.length ? (
              <RequestLines
                requests={requests.data.items.slice(0, REQUESTS_SHOWN)}
              />
            ) : (
              <p className="text-muted-foreground">{tRequests("empty")}</p>
            )}
          </SettingsCard>
          <Card className="gap-3 px-5.5">
            <div className="flex items-center gap-2">
              <Sparkles aria-hidden className="size-4.5 text-primary" />
              <h2 className="text-lg">{t("ai.title")}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{t("ai.body")}</p>
            <Button asChild variant="outline" className="self-start">
              <Link href={PORTALS.doctor.aiAssistant}>{t("ai.open")}</Link>
            </Button>
          </Card>
        </div>
      </div>
      {open && <VisitDetails visit={open} onClose={() => setOpenId(null)} />}
    </>
  );
}

/** `value` is undefined while loading, and null when that failed. */
function Tile({
  name,
  value,
  detail,
  isUrgent = false,
}: {
  name: string;
  value: number | null | undefined;
  detail: string;
  isUrgent?: boolean;
}) {
  return (
    <Card className="gap-1 px-5 py-4.5">
      <dt className="text-[0.8125rem] text-muted-foreground">{name}</dt>
      {value === undefined ? (
        <dd>
          <Skeleton className="h-14" />
        </dd>
      ) : (
        <>
          <dd
            className={cn(
              "text-3xl font-bold tracking-tight text-primary",
              isUrgent && "text-terracotta",
            )}
          >
            {value ?? "—"}
          </dd>
          <dd className="text-[0.8125rem] text-muted-foreground">
            {value !== null && detail}
          </dd>
        </>
      )}
    </Card>
  );
}

function NowInRoom({
  visit,
  onOpen,
}: {
  visit: DoctorVisit;
  onOpen: () => void;
}) {
  const t = useTranslations("today");
  const tSchedule = useTranslations("schedule");
  const locale = useLocale();
  const getName = usePersonName();
  return (
    <Card
      role="region"
      aria-label={t("now")}
      className="gap-4 border-t-4 border-t-primary px-5.5"
    >
      <p className="text-xs font-bold tracking-wide text-primary uppercase">
        {t("now")}
      </p>
      <div className="flex items-center gap-3.5">
        <Avatar className="size-12">
          <AvatarFallback aria-hidden>
            {getInitials(visit.patientName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h2 className="text-lg break-words">{getName(visit)}</h2>
          <p className="text-[0.8125rem] text-muted-foreground">
            {visit.sharedUntil
              ? tSchedule("sharedUntil", {
                  date: formatDate(visit.sharedUntil, locale),
                })
              : tSchedule("notShared")}
          </p>
        </div>
      </div>
      <Button onClick={onOpen}>{t("openVisit")}</Button>
    </Card>
  );
}

function RequestLines({
  requests,
}: {
  requests: {
    id: string;
    patientName: string;
    startsAt: Date;
    urgency: string | null;
  }[];
}) {
  const tRequests = useTranslations("requests");
  const locale = useLocale();
  return (
    <ul className="flex flex-col divide-y">
      {requests.map(({ id, patientName, startsAt, urgency }) => (
        <li
          key={id}
          className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
        >
          <p className="min-w-0 break-words">
            <strong>
              <bdi>{patientName}</bdi>
            </strong>
            {" · "}
            {formatShortDayTime(startsAt, locale)}
          </p>
          {urgency === "URGENT" && (
            <Badge variant="destructive">{tRequests("urgency.URGENT")}</Badge>
          )}
        </li>
      ))}
    </ul>
  );
}
