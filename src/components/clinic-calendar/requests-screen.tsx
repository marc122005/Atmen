"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  ProposedTime,
  RequestButtons,
  RequestDialogs,
  useRequestAnswers,
} from "~/components/clinic-calendar/request-answers";
import {
  type ClinicRequest,
  useClinicRequests,
} from "~/components/clinic-calendar/use-clinic-visits";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Card } from "~/components/ui/card";
import { useVisitFacts } from "~/components/visits/use-visits";
import { getInitials } from "~/lib/initials";

/** Everything the clinic still has to answer, whatever the day or the branch. */
export function ClinicRequestsScreen() {
  const t = useTranslations("clinicRequests");
  const tRequests = useTranslations("requests");
  const [done, setDone] = useState<string | null>(null);
  const { data, isError, refetch } = useClinicRequests();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {t("title")}
        </p>
        <h1 className="text-4xl tracking-tight">
          {data ? t("count", { count: data.total }) : t("title")}
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {data?.items.length ? (
        <ul className="flex flex-col gap-5">
          {data.items.map((request) => (
            <RequestRow key={request.id} request={request} onDone={setDone} />
          ))}
        </ul>
      ) : (
        <Card className="px-5.5">
          {data ? (
            <p className="text-muted-foreground">{t("empty")}</p>
          ) : (
            <CardPlaceholder
              rows={3}
              isError={isError}
              onRetry={() => void refetch()}
            />
          )}
        </Card>
      )}
      {data && data.total > data.items.length && (
        <p className="text-sm text-muted-foreground">
          {tRequests("moreLater", { count: data.total - data.items.length })}
        </p>
      )}
      <p className="rounded-xl bg-secondary px-4.5 py-3.5 text-sm text-secondary-foreground">
        {t("note")}
      </p>
    </div>
  );
}

function RequestRow({
  request,
  onDone,
}: {
  request: ClinicRequest;
  onDone: (message: string) => void;
}) {
  const tRecords = useTranslations("records");
  const getFacts = useVisitFacts();
  const answers = useRequestAnswers(request, onDone);
  const { patientName, doctorName, branchName, proposedStartsAt } = request;
  return (
    <li aria-label={patientName}>
      <Card className="gap-5 px-5.5 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar className="size-11">
            <AvatarFallback aria-hidden>
              {getInitials(patientName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h2 className="text-base break-words">
              <bdi>{patientName}</bdi>
            </h2>
            <p className="text-[0.8125rem] break-words text-muted-foreground">
              {getFacts({
                ...request,
                place: branchName
                  ? { nameAr: branchName, nameEn: branchName }
                  : null,
              })}
            </p>
            <p className="text-sm break-words">
              {tRecords("doctor", { name: doctorName })}
            </p>
            <ProposedTime startsAt={proposedStartsAt} />
          </div>
        </div>
        <RequestButtons answers={answers} />
      </Card>
      <RequestDialogs request={request} answers={answers} />
    </li>
  );
}
