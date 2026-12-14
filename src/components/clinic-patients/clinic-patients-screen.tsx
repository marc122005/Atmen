"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { PatientSheet } from "~/components/clinic-patients/patient-sheet";
import { RegisterCard } from "~/components/clinic-patients/register-card";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDate, formatPhone } from "~/lib/format";
import { getAge } from "~/lib/time";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Person = RouterOutputs["clinicPatient"]["list"]["items"][number];

const LINK_LOOK = {
  LINKED: "default",
  ASKED: "warning",
  NOT_LINKED: "secondary",
} as const;

const REGISTER_ID = "register";

export function ClinicPatientsScreen() {
  const t = useTranslations("clinicPatients");
  const tPages = useTranslations("portals.clinic");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const count = useQuery(trpc.clinicPatient.count.queryOptions());
  const query = useInfiniteQuery(
    trpc.clinicPatient.list.infiniteQueryOptions(
      { search: search || undefined },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
      },
    ),
  );
  const people = query.data?.pages.flatMap(({ items }) => items);
  const onSaved = async (text: string) => {
    await queryClient.invalidateQueries({
      queryKey: trpc.clinicPatient.pathKey(),
    });
    setMessage(text);
    setOpenedId(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("patients")}
          </p>
          <h1 className="text-4xl tracking-tight">
            {count.data === undefined
              ? tPages("patients")
              : t("title", { count: count.data })}
          </h1>
        </div>
        <Button asChild size="lg" className="xl:hidden">
          <a href={`#${REGISTER_ID}`}>{t("register.title")}</a>
        </Button>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="clinic" className="sm:hidden" />
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <div className="grid items-start gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Card
          aria-busy={query.isPlaceholderData}
          className={cn(
            "min-w-0 gap-4 px-4 sm:px-5.5",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          {!people ? (
            <CardPlaceholder
              rows={5}
              isError={query.isError}
              onRetry={() => void query.refetch()}
            />
          ) : people.length ? (
            <PeopleTable people={people} onOpen={setOpenedId} />
          ) : (
            <p className="py-6 text-center text-muted-foreground">
              {t(search ? "noMatch" : "empty")}
            </p>
          )}
          {people && query.isError ? (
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
        <div id={REGISTER_ID} className="min-w-0 scroll-mt-24">
          <RegisterCard onSaved={onSaved} />
        </div>
      </div>
      {openedId && (
        <PatientSheet
          clinicPatientId={openedId}
          onClose={() => setOpenedId(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function PeopleTable({
  people,
  onOpen,
}: {
  people: Person[];
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("clinicPatients");
  return (
    <table className="w-full text-start text-sm">
      <thead className="text-xs text-muted-foreground uppercase">
        <tr className="*:px-2 *:pb-3 *:text-start *:font-semibold">
          <th scope="col">{t("columns.name")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.age")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.phone")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.lastVisit")}
          </th>
          <th scope="col">{t("columns.link")}</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {people.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            onOpen={() => onOpen(person.id)}
          />
        ))}
      </tbody>
    </table>
  );
}

function PersonRow({
  person: { name, phone, dateOfBirth, sex, link, lastVisit },
  onOpen,
}: {
  person: Person;
  onOpen: () => void;
}) {
  const t = useTranslations("clinicPatients");
  const tPatients = useTranslations("patients");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const ageAndSex = [
    dateOfBirth && getAge(dateOfBirth, new Date()),
    sex && tPatients(`sex.${sex}`),
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const number = phone && <bdi dir="ltr">{formatPhone(phone)}</bdi>;
  return (
    <tr className="relative *:px-2 *:py-3 hover:bg-sage/50">
      <th scope="row" className="text-start">
        <button
          type="button"
          onClick={onOpen}
          // The whole row opens it.
          className="cursor-pointer rounded-md text-start text-[0.9375rem] font-bold break-words outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <bdi>{name}</bdi>
        </button>
        <span className="block text-[0.8125rem] font-normal text-muted-foreground md:hidden">
          {number}
        </span>
      </th>
      <td className="whitespace-nowrap text-muted-foreground max-md:hidden">
        {ageAndSex || "—"}
      </td>
      <td className="whitespace-nowrap text-muted-foreground max-md:hidden">
        {number ?? "—"}
      </td>
      <td className="max-md:hidden">
        {lastVisit ? (
          <>
            <span className="block break-words">
              {tRecords("doctor", { name: lastVisit.doctor })}
            </span>
            <span className="block text-muted-foreground">
              {formatDate(lastVisit.at, locale)}
            </span>
          </>
        ) : (
          "—"
        )}
      </td>
      <td>
        <Badge variant={LINK_LOOK[link]}>{t(`link.${link}`)}</Badge>
      </td>
    </tr>
  );
}
