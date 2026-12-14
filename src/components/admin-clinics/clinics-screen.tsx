"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { FilterChips } from "~/components/admin/filter-chips";
import { ReasonDialog } from "~/components/admin/reason-dialog";
import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { RecordSheet } from "~/components/records/record-sheet";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDateTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { VerificationStatus } from "../../../generated/prisma/enums";

type Clinic = RouterOutputs["adminClinic"]["list"]["items"][number];

const STATUS_LOOK = {
  PENDING: "warning",
  APPROVED: "default",
  REJECTED: "secondary",
  REVOKED: "destructive",
} as const;

const STATUSES = ["ANY", ...Object.values(VerificationStatus)] as const;

export function ClinicsScreen() {
  const t = useTranslations("adminClinics");
  const tPages = useTranslations("portals.admin");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("ANY");
  const [opened, setOpened] = useState<Clinic | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const count = useQuery(trpc.adminClinic.count.queryOptions());
  const query = useInfiniteQuery(
    trpc.adminClinic.list.infiniteQueryOptions(
      {
        status: status === "ANY" ? undefined : status,
        search: search || undefined,
      },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
        staleTime: 0,
      },
    ),
  );
  const clinics = query.data?.pages.flatMap(({ items }) => items);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {tPages("clinics")}
        </p>
        <h1 className="text-4xl tracking-tight">
          {count.data === undefined
            ? tPages("clinics")
            : t("title", { count: count.data })}
        </h1>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="admin" className="sm:hidden" />
      <FilterChips
        label={t("columns.status")}
        value={status}
        choices={STATUSES.map((one) => [one, t(`status.${one}`)] as const)}
        onChange={setStatus}
      />
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <Card
        aria-busy={query.isPlaceholderData}
        className={cn(
          "min-w-0 gap-4 px-4 sm:px-5.5",
          query.isPlaceholderData && "opacity-60",
        )}
      >
        {!clinics ? (
          <CardPlaceholder
            rows={5}
            isError={query.isError}
            onRetry={() => void query.refetch()}
          />
        ) : clinics.length ? (
          <ClinicTable clinics={clinics} onOpen={setOpened} />
        ) : (
          <p className="py-6 text-center text-muted-foreground">
            {t("noMatch")}
          </p>
        )}
        {query.isFetchNextPageError ? (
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
      {opened && (
        <ClinicSheet
          clinic={opened}
          onClose={() => setOpened(null)}
          onSaved={async (text) => {
            await Promise.all([
              queryClient.invalidateQueries({
                queryKey: trpc.adminClinic.pathKey(),
              }),
              queryClient.invalidateQueries({
                queryKey: trpc.adminVerification.pathKey(),
              }),
            ]);
            setMessage(text);
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}

function ClinicTable({
  clinics,
  onOpen,
}: {
  clinics: Clinic[];
  onOpen: (clinic: Clinic) => void;
}) {
  const t = useTranslations("adminClinics");
  const isArabic = useLocale() === "ar";
  return (
    <table className="w-full text-start text-sm">
      <thead className="text-xs text-muted-foreground uppercase">
        <tr className="*:px-2 *:pb-3 *:text-start *:font-semibold">
          <th scope="col">{t("columns.name")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.area")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.branches")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.doctors")}
          </th>
          <th scope="col" className="max-md:hidden">
            {t("columns.staff")}
          </th>
          <th scope="col">{t("columns.status")}</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {clinics.map((clinic) => {
          const { id, area, verificationStatus: status } = clinic;
          return (
            <tr key={id} className="relative *:px-2 *:py-3 hover:bg-sage/50">
              <th scope="row" className="text-start">
                <button
                  type="button"
                  onClick={() => onOpen(clinic)}
                  // The whole row opens it.
                  className="cursor-pointer rounded-md text-start text-[0.9375rem] font-bold break-words outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <bdi>{isArabic ? clinic.nameAr : clinic.nameEn}</bdi>
                </button>
              </th>
              <td className="text-muted-foreground max-md:hidden">
                {area ? (isArabic ? area.nameAr : area.nameEn) : "—"}
              </td>
              <td className="max-md:hidden">{clinic.branchCount}</td>
              <td className="max-md:hidden">{clinic.doctorCount}</td>
              <td className="max-md:hidden">{clinic.staffCount}</td>
              <td>
                <Badge variant={STATUS_LOOK[status]}>
                  {t(`status.${status}`)}
                </Badge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ClinicSheet({
  clinic,
  onClose,
  onSaved,
}: {
  clinic: Clinic;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const t = useTranslations("adminClinics");
  const locale = useLocale();
  const isArabic = locale === "ar";
  const trpc = useTRPC();
  const [isAsking, setIsAsking] = useState(false);
  const suspend = useMutation(
    trpc.adminClinic.suspend.mutationOptions({
      onSuccess: () => onSaved(t("suspended")),
    }),
  );
  const reopen = useMutation(
    trpc.adminClinic.reopen.mutationOptions({
      onSuccess: () => onSaved(t("reopened")),
    }),
  );
  const { id: listedId, verificationStatus: status, owner } = clinic;
  const name = isArabic ? clinic.nameAr : clinic.nameEn;
  return (
    <RecordSheet title={name} description={t("about")} onClose={onClose}>
      <dl className="flex flex-col divide-y text-sm">
        {(
          [
            [
              t("columns.status"),
              <Badge key="status" variant={STATUS_LOOK[status]}>
                {t(`status.${status}`)}
              </Badge>,
            ],
            [t("license"), <bdi key="license">{clinic.licenseNumber}</bdi>],
            [t("owner"), <bdi key="owner">{owner.name}</bdi>],
            [t("email"), <bdi key="email">{owner.email}</bdi>],
            [t("createdAt"), formatDateTime(clinic.createdAt, locale)],
            [t("columns.branches"), clinic.branchCount],
            [t("columns.doctors"), clinic.doctorCount],
            [t("columns.staff"), clinic.staffCount],
          ] as const
        ).map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 font-bold break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {status === "APPROVED" && (
        <Button
          variant="destructive"
          className="self-start"
          onClick={() => setIsAsking(true)}
        >
          {t("suspend")}
        </Button>
      )}
      {status === "REVOKED" && (
        <Button className="self-start" onClick={() => setIsAsking(true)}>
          {t("reopen")}
        </Button>
      )}
      {(status === "PENDING" || status === "REJECTED") && (
        <p className="text-sm text-muted-foreground">{t("seeLicense")}</p>
      )}
      {isAsking && status === "APPROVED" && (
        <ReasonDialog
          title={t("suspendTitle", { name })}
          body={t("suspendBody")}
          confirm={t("suspend")}
          failed={suspend.isError ? t("failed") : null}
          isSending={suspend.isPending}
          onConfirm={(reason) => suspend.mutate({ listedId, reason })}
          onClose={() => setIsAsking(false)}
        />
      )}
      {isAsking && status === "REVOKED" && (
        <ConfirmDialog
          title={t("reopenTitle", { name })}
          body={t("reopenBody")}
          confirm={t("reopen")}
          failed={reopen.isError ? t("failed") : null}
          isSending={reopen.isPending}
          onConfirm={() => reopen.mutate({ listedId })}
          onClose={() => setIsAsking(false)}
        />
      )}
    </RecordSheet>
  );
}
