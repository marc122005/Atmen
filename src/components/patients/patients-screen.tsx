"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { cn } from "cn";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { RequestAccess } from "~/components/patients/request-access";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDate } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { getAge, getDaysLeft } from "~/lib/time";
import {
  ENDING_SOON_DAYS,
  PATIENT_FILTERS,
  type PatientFilter,
} from "~/schemas/doctor-patient";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Patient = RouterOutputs["doctorPatient"]["list"]["items"][number];

export function PatientsScreen() {
  const t = useTranslations("patients");
  const trpc = useTRPC();
  const { text, setText } = usePortalSearch();
  const [filter, setFilter] = useState<PatientFilter | null>(null);
  const search = useDelayed(text.trim());

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const count = useQuery(trpc.doctor.sharing.queryOptions());
  const query = useInfiniteQuery(
    trpc.doctorPatient.list.infiniteQueryOptions(
      { filter: filter ?? undefined, search: search || undefined },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
        // Reading the conditions is in the patients' audit log each time.
        refetchOnWindowFocus: false,
        retry: false,
      },
    ),
  );
  const patients = query.data?.pages.flatMap(({ items }) => items);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">
            {count.data
              ? t("title", { count: count.data.total })
              : t("eyebrow")}
          </h1>
        </div>
        <RequestAccess>
          <Plus aria-hidden />
          {t("request")}
        </RequestAccess>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="doctor" className="sm:hidden" />
      <div
        role="group"
        aria-label={t("filters.label")}
        className="flex flex-wrap gap-2"
      >
        {[null, ...PATIENT_FILTERS].map((choice) => (
          <Button
            key={choice ?? "all"}
            variant="secondary"
            size="sm"
            aria-pressed={choice === filter}
            onClick={() => setFilter(choice)}
            className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
          >
            {t(`filters.${choice ?? "all"}`)}
          </Button>
        ))}
      </div>
      <Card
        aria-busy={query.isPlaceholderData}
        className={cn(
          "gap-4 px-4 sm:px-5.5",
          query.isPlaceholderData && "opacity-60",
        )}
      >
        {!patients ? (
          <CardPlaceholder
            rows={5}
            isError={query.isError}
            onRetry={() => void query.refetch()}
          />
        ) : patients.length ? (
          <PatientTable patients={patients} />
        ) : (
          <p className="py-6 text-center text-muted-foreground">
            {t(filter !== null || search ? "noMatch" : "empty")}
          </p>
        )}
        {patients && query.isError ? (
          <CardPlaceholder
            rows={1}
            isError
            onRetry={() => void query.fetchNextPage()}
          />
        ) : (
          query.hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t("more")}
            </Button>
          )
        )}
      </Card>
    </div>
  );
}

/** "34 · F" */
function useAgeAndSex() {
  const t = useTranslations("patients");
  return ({ dateOfBirth, sex }: Pick<Patient, "dateOfBirth" | "sex">) =>
    [dateOfBirth && getAge(dateOfBirth, new Date()), sex && t(`sex.${sex}`)]
      .filter((part) => part !== null)
      .join(" · ");
}

function PatientTable({ patients }: { patients: Patient[] }) {
  const t = useTranslations("patients");
  return (
    <table className="w-full text-start text-sm">
      <thead className="text-xs text-muted-foreground uppercase">
        <tr className="*:px-2 *:pb-3 *:text-start *:font-semibold">
          <th scope="col">{t("columns.patient")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.age")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.condition")}
          </th>
          <th scope="col">{t("columns.ends")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.lastVisit")}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {patients.map((patient) => (
          <PatientRow key={patient.patientId} patient={patient} />
        ))}
      </tbody>
    </table>
  );
}

function PatientRow({ patient }: { patient: Patient }) {
  const t = useTranslations("patients");
  const tAccess = useTranslations("access");
  const locale = useLocale();
  const { patientId, name, expiresAt, lastVisitAt } = patient;
  const ageAndSex = useAgeAndSex()(patient);
  const daysLeft = getDaysLeft(expiresAt, new Date());
  const condition =
    patient.condition ??
    t(patient.sharesDiagnoses ? "noCondition" : "notShared");
  return (
    <tr className="relative *:px-2 *:py-3 hover:bg-sage/50">
      <th scope="row" className="text-start">
        <span className="flex items-center gap-3">
          <Avatar className="size-9">
            <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <Link
              href={`${PORTALS.doctor.patientRecord}/${patientId}`}
              // The whole row opens the file.
              className="rounded-md text-[0.9375rem] font-bold break-words outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <bdi>{name}</bdi>
            </Link>
            <span className="block text-[0.8125rem] font-normal text-muted-foreground md:hidden">
              {ageAndSex}
              {ageAndSex && " · "}
              <bdi>{condition}</bdi>
            </span>
          </span>
        </span>
      </th>
      <td className="text-muted-foreground max-md:hidden">
        {ageAndSex || "—"}
      </td>
      <td
        className={cn(
          "break-words max-md:hidden",
          !patient.condition && "text-muted-foreground",
        )}
      >
        <bdi>{condition}</bdi>
      </td>
      <td
        className={cn(
          "whitespace-nowrap text-muted-foreground",
          daysLeft <= ENDING_SOON_DAYS && "font-bold text-destructive",
        )}
      >
        {tAccess("days", { count: daysLeft })}
      </td>
      <td className="text-muted-foreground max-md:hidden">
        {lastVisitAt ? formatDate(lastVisitAt, locale) : "—"}
      </td>
    </tr>
  );
}
