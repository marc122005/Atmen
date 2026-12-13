"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  CardContacts,
  CardDetails,
} from "~/components/emergency-card/card-details";
import { useScopeNames } from "~/components/family/use-family";
import { Timeline } from "~/components/records/timeline";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { PORTALS } from "~/lib/portals";
import { useTRPC } from "~/trpc/react";

/** The file of someone in the family: a child's to manage, or what a relative shares. */
export function FamilyFile({ patientId }: { patientId: string }) {
  const t = useTranslations("family.file");
  const getScopes = useScopeNames();
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.family.get.queryOptions(undefined, { refetchOnWindowFocus: false }),
  );
  if (!data)
    return (
      <Card className="px-5.5">
        <CardPlaceholder
          rows={5}
          isError={isError}
          onRetry={() => void refetch()}
        />
      </Card>
    );

  const member = data.members.find((row) => row.patientId === patientId);
  if (!member || member.theirFile.access === "NONE")
    return (
      <Card className="items-center gap-2 px-6 py-12 text-center">
        <h1 className="text-lg">{t("notFound")}</h1>
        <p className="text-muted-foreground">{t("notFoundBody")}</p>
        <Button asChild variant="outline" className="mt-2">
          <Link href={PORTALS.patient.family}>{t("back")}</Link>
        </Button>
      </Card>
    );

  const { name, isDependent, theirFile } = member;
  const { access, scopes } = theirFile;
  const canManage = access === "MANAGE";
  const heading = (
    <div className="flex flex-col items-start gap-1">
      <p className="text-xs font-bold tracking-wide text-primary uppercase">
        {t("eyebrow")}
      </p>
      <h1 className="text-4xl tracking-tight break-words">
        {t("title", { name })}
      </h1>
      {scopes.length > 0 && !isDependent && (
        <p className="text-muted-foreground">{getScopes(scopes)}</p>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link href={PORTALS.patient.family}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {t("back")}
        </Link>
      </Button>
      <p className="rounded-md border bg-secondary px-4 py-3 text-sm font-semibold">
        {t(canManage ? "manage" : "view", { name })} {t("hidden")}
      </p>
      {scopes.length > 0 ? (
        <Timeline file={{ patientId, scopes, canManage }} heading={heading} />
      ) : (
        heading
      )}
      <FamilyEmergencyCard patientId={patientId} />
    </div>
  );
}

function FamilyEmergencyCard({ patientId }: { patientId: string }) {
  const t = useTranslations("family.file");
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.family.emergencyCard.queryOptions(
      { patientId },
      // Each time is written in the audit log.
      { refetchOnWindowFocus: false },
    ),
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl">{t("card")}</h2>
      {data ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <CardDetails card={data} />
          <CardContacts contacts={data.contacts} />
        </div>
      ) : data === null ? (
        <p className="text-muted-foreground">{t("noCard")}</p>
      ) : (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={3}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      )}
    </section>
  );
}
