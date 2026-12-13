"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  useRelationshipName,
  useScopeNames,
} from "~/components/family/use-family";
import { SharedRecords } from "~/components/patients/shared-records";
import { WriteCard } from "~/components/patients/write-record";
import { PortalSearch } from "~/components/portal/portal-search";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { getInitials } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { getAge, getDaysLeft } from "~/lib/time";
import { ENDING_SOON_DAYS } from "~/schemas/doctor-patient";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { RecordScope } from "../../../generated/prisma/enums";

type OpenFile = RouterOutputs["doctorPatient"]["open"];

/** What each tab shows. Family history isn't made of records, so it has a tab of its own. */
const TABS = {
  timeline: Object.values(RecordScope).filter(
    (scope) => scope !== "FAMILY_HISTORY",
  ),
  labs: ["LABS"],
  medicines: ["MEDICATIONS", "PRESCRIPTIONS"],
  scans: ["IMAGING"],
  notes: ["VISITS", "DIAGNOSES"],
  family: ["FAMILY_HISTORY"],
} satisfies Record<string, RecordScope[]>;
type Tab = keyof typeof TABS;

/** A patient's file, as far as they share it with this doctor. */
export function PatientFile({ patientId }: { patientId: string }) {
  const t = useTranslations("patientFile");
  const trpc = useTRPC();
  const [tab, setTab] = useState<Tab>("timeline");
  const { data, error, refetch } = useQuery(
    trpc.doctorPatient.open.queryOptions(
      { patientId },
      // Asks the server once each time the file is opened, because each time is in the audit log.
      { gcTime: 0, staleTime: Infinity, retry: false },
    ),
  );
  if (!data)
    return error?.data?.code === "NOT_FOUND" ? (
      <FileMessage title={t("notShared.title")} body={t("notShared.body")} />
    ) : (
      <Card className="px-5.5">
        <CardPlaceholder
          rows={5}
          isError={error !== null}
          onRetry={() => void refetch()}
        />
      </Card>
    );

  const scopes: RecordScope[] = TABS[tab];
  const shared = scopes.filter((scope) => data.scopes.includes(scope));
  const locked = scopes.filter((scope) => !data.scopes.includes(scope));
  return (
    <div className="flex flex-col gap-5">
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link href={PORTALS.doctor.patients}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {t("back")}
        </Link>
      </Button>
      <FileHeader file={data} />
      <PortalSearch portal="doctor" className="sm:hidden" />
      <div
        role="group"
        aria-label={t("tabs.label")}
        className="flex flex-wrap gap-2"
      >
        {(Object.keys(TABS) as Tab[]).map((name) => (
          <Button
            key={name}
            variant="secondary"
            aria-pressed={name === tab}
            onClick={() => setTab(name)}
            className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
          >
            {t(`tabs.${name}`)}
          </Button>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.77fr_1fr]">
        <section
          aria-label={t(`tabs.${tab}`)}
          className="flex min-w-0 flex-col gap-4"
        >
          {shared.length > 0 &&
            (tab === "family" ? (
              <FamilyHistory patientId={patientId} />
            ) : (
              <SharedRecords key={tab} patientId={patientId} scopes={shared} />
            ))}
          {locked.length > 0 && <Locked scopes={locked} />}
        </section>
        <div className="flex min-w-0 flex-col gap-5">
          <Allergies allergies={data.allergies} />
          <Medicines medicines={data.medicines} />
          <WriteCard patientId={patientId} file={data} />
        </div>
      </div>
    </div>
  );
}

/** Instead of a file: none is chosen, or it isn't shared. */
export function FileMessage({ title, body }: { title: string; body: string }) {
  const t = useTranslations("patientFile");
  return (
    <Card className="items-center gap-2 px-6 py-12 text-center">
      <h1 className="text-lg">{title}</h1>
      <p className="text-muted-foreground">{body}</p>
      <Button asChild variant="outline" className="mt-2">
        <Link href={PORTALS.doctor.patients}>{t("back")}</Link>
      </Button>
    </Card>
  );
}

function FileHeader({ file }: { file: OpenFile }) {
  const t = useTranslations("patientFile");
  const tPatients = useTranslations("patients");
  const tAccess = useTranslations("access");
  const getScopes = useScopeNames();
  const { name, mrn, sex, dateOfBirth, scopes, expiresAt } = file;
  const now = new Date();
  const daysLeft = getDaysLeft(expiresAt, now);
  return (
    <Card className="flex-row flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5.5">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar className="size-15">
          <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h1 className="text-3xl tracking-tight break-words">
            <bdi>{name}</bdi>
          </h1>
          <p className="text-sm text-muted-foreground">
            {[
              dateOfBirth && t("age", { age: getAge(dateOfBirth, now) }),
              sex && tPatients(`sexLong.${sex}`),
            ].map((part) => part && `${part} · `)}
            <bdi dir="ltr">{mrn}</bdi>
          </p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1.5 sm:items-end">
        <Badge
          variant={daysLeft <= ENDING_SOON_DAYS ? "destructive" : "default"}
        >
          <ShieldCheck aria-hidden />
          {t("sharedWithYou", { left: tAccess("days", { count: daysLeft }) })}
        </Badge>
        <p className="max-w-80 text-[0.8125rem] text-muted-foreground sm:text-end">
          {getScopes(scopes)}
        </p>
      </div>
    </Card>
  );
}

/** Never says how much there is, or that there is anything. */
function Locked({ scopes }: { scopes: RecordScope[] }) {
  const t = useTranslations("patientFile.locked");
  const getScopes = useScopeNames();
  return (
    <Card className="flex-row items-start gap-3 bg-secondary px-5.5">
      <Lock
        aria-hidden
        className="mt-1 size-4.5 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0">
        <p className="font-bold">{t("title", { scopes: getScopes(scopes) })}</p>
        <p className="text-sm text-muted-foreground">{t("body")}</p>
      </div>
    </Card>
  );
}

function NotShared() {
  const t = useTranslations("patientFile.locked");
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Lock aria-hidden className="size-4" />
      {t("short")}
    </p>
  );
}

function Allergies({ allergies }: Pick<OpenFile, "allergies">) {
  const t = useTranslations("patientFile.allergies");
  const tSeverity = useTranslations("records.severity");
  return (
    <SettingsCard title={t("title")}>
      {!allergies ? (
        <NotShared />
      ) : allergies.length ? (
        <ul className="flex flex-col gap-3">
          {allergies.map(({ id, allergen, severity, reaction }) => (
            <li key={id} className="flex items-start gap-2 text-destructive">
              <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0" />
              <span className="min-w-0 break-words">
                <strong>
                  <bdi>{allergen}</bdi>
                </strong>
                {" · "}
                {tSeverity(severity)}
                {reaction && (
                  <span className="block text-sm text-muted-foreground">
                    <bdi>{reaction}</bdi>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </SettingsCard>
  );
}

function Medicines({ medicines }: Pick<OpenFile, "medicines">) {
  const t = useTranslations("patientFile.medicines");
  return (
    <SettingsCard title={t("title")}>
      {!medicines ? (
        <NotShared />
      ) : medicines.length ? (
        <ul className="flex flex-col gap-3">
          {medicines.map(({ id, drugName, dose, frequency }) => (
            <li key={id} className="break-words">
              <strong>
                <bdi>{drugName}</bdi>
              </strong>
              {[dose, frequency].map(
                (part, index) =>
                  part && (
                    <span key={index} className="text-sm text-muted-foreground">
                      {" · "}
                      <bdi>{part}</bdi>
                    </span>
                  ),
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </SettingsCard>
  );
}

function FamilyHistory({ patientId }: { patientId: string }) {
  const t = useTranslations("patientFile");
  const getRelationship = useRelationshipName();
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.doctorPatient.familyHistory.queryOptions(
      { patientId },
      { gcTime: 0, staleTime: Infinity, retry: false },
    ),
  );
  return (
    <SettingsCard title={t("tabs.family")}>
      {!data ? (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {data.map(({ id, relationship, conditionName, notes }) => (
            <li key={id}>
              <p className="font-bold break-words">
                <bdi>{conditionName}</bdi>
              </p>
              <p className="text-[0.8125rem] break-words text-muted-foreground">
                {getRelationship(relationship)}
                {notes && (
                  <>
                    {" · "}
                    <bdi>{notes}</bdi>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("emptyFamily")}</p>
      )}
    </SettingsCard>
  );
}
