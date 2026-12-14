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

import { FilterChips } from "~/components/admin/filter-chips";
import { VerificationCard } from "~/components/admin-verifications/verification-card";
import { AuthAlert } from "~/components/auth/auth-alert";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDateTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import {
  VerificationStatus,
  type VerificationSubject,
} from "../../../generated/prisma/enums";

type Request = RouterOutputs["adminVerification"]["list"]["items"][number];
type Subject = VerificationSubject | "ALL";

const SUBJECTS = ["ALL", "DOCTOR", "CLINIC"] as const satisfies Subject[];

/** Licenses to check, and the ones that were checked before. */
export function VerificationsScreen() {
  const t = useTranslations("adminVerifications");
  const tPages = useTranslations("portals.admin");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [subject, setSubject] = useState<Subject>("ALL");
  const [status, setStatus] = useState<VerificationStatus>("PENDING");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const count = useQuery(
    trpc.adminVerification.countWaiting.queryOptions(undefined, {
      staleTime: 0,
    }),
  );
  const query = useInfiniteQuery(
    trpc.adminVerification.list.infiniteQueryOptions(
      {
        status,
        subject: subject === "ALL" ? undefined : subject,
        search: search || undefined,
      },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
        staleTime: 0,
      },
    ),
  );
  const requests = query.data?.pages.flatMap(({ items }) => items);
  // The first one is open until another is chosen.
  const shownId =
    requests?.find(({ id }) => id === openedId)?.id ?? requests?.[0]?.id;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("verifications")}
          </p>
          <h1 className="text-4xl tracking-tight">
            {count.data === undefined
              ? tPages("verifications")
              : t("title", { count: count.data })}
          </h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        <FilterChips
          label={t("subjectLabel")}
          value={subject}
          choices={SUBJECTS.map((one) => [one, t(`subjects.${one}`)] as const)}
          onChange={setSubject}
        />
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="admin" className="sm:hidden" />
      <FilterChips
        label={t("statusLabel")}
        value={status}
        choices={Object.values(VerificationStatus).map(
          (one) => [one, t(`status.${one}`)] as const,
        )}
        onChange={(next) => {
          setStatus(next);
          setMessage(null);
        }}
      />
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      {!requests ? (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={5}
            isError={query.isError}
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : !shownId ? (
        <Card className="px-5.5">
          <p className="py-6 text-center text-muted-foreground">
            {t(search ? "noMatch" : "empty")}
          </p>
        </Card>
      ) : (
        <div
          aria-busy={query.isPlaceholderData}
          className={cn(
            "grid grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_2fr]",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          <div className="flex min-w-0 flex-col gap-2.5">
            <ul className="flex flex-col gap-2.5">
              {requests.map((request) => (
                <RequestRow
                  key={request.id}
                  request={request}
                  isOpen={request.id === shownId}
                  onOpen={() => setOpenedId(request.id)}
                />
              ))}
            </ul>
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
          </div>
          <VerificationCard
            key={shownId}
            requestId={shownId}
            onReviewed={async (decision) => {
              await queryClient.invalidateQueries({
                queryKey: trpc.adminVerification.pathKey(),
              });
              setMessage(t(`done.${decision}`));
            }}
          />
        </div>
      )}
    </div>
  );
}

function RequestRow({
  request: { subjectType, doctorName, clinic, submittedAt },
  isOpen,
  onOpen,
}: {
  request: Request;
  isOpen: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("adminVerifications");
  const locale = useLocale();
  const isDoctor = subjectType === "DOCTOR";
  return (
    <li>
      <button
        type="button"
        aria-current={isOpen || undefined}
        onClick={onOpen}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg border bg-card px-3.5 py-3 text-start outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring aria-current:border-primary aria-current:bg-accent"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold break-words">
            <bdi>
              {doctorName ??
                (locale === "ar" ? clinic?.nameAr : clinic?.nameEn)}
            </bdi>
          </span>
          <span className="block text-[0.8125rem] text-muted-foreground">
            {formatDateTime(submittedAt, locale)}
          </span>
        </span>
        <Badge variant={isDoctor ? "default" : "warning"}>
          {t(isDoctor ? "doctor" : "clinic")}
        </Badge>
      </button>
    </li>
  );
}
