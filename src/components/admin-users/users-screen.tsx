"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { FilterChips } from "~/components/admin/filter-chips";
import { AddAdmin } from "~/components/admin-users/add-admin";
import { UserSheet } from "~/components/admin-users/user-sheet";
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
import { ROLE_GROUPS } from "~/schemas/admin-user";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { AccountStatus } from "../../../generated/prisma/enums";

type Account = RouterOutputs["adminUser"]["list"]["items"][number];

export const STATUS_LOOK = {
  PENDING: "warning",
  APPROVED: "default",
  REJECTED: "secondary",
  SUSPENDED: "destructive",
  CLOSED: "secondary",
} as const;

const STATUSES = ["ANY", ...Object.values(AccountStatus)] as const;

export function UsersScreen() {
  const t = useTranslations("adminUsers");
  const tPages = useTranslations("portals.admin");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [group, setGroup] = useState<(typeof ROLE_GROUPS)[number]>("ALL");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("ANY");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const count = useQuery(trpc.adminUser.count.queryOptions());
  const query = useInfiniteQuery(
    trpc.adminUser.list.infiniteQueryOptions(
      {
        group,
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
  const accounts = query.data?.pages.flatMap(({ items }) => items);
  const onSaved = async (text: string) => {
    await queryClient.invalidateQueries({
      queryKey: trpc.adminUser.pathKey(),
    });
    setMessage(text);
    setOpenedId(null);
    setIsAdding(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("users")}
          </p>
          <h1 className="text-4xl tracking-tight">
            {count.data === undefined
              ? tPages("users")
              : t("title", { count: count.data })}
          </h1>
        </div>
        <Button size="lg" onClick={() => setIsAdding(true)}>
          <Plus aria-hidden />
          {t("add.title")}
        </Button>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="admin" className="sm:hidden" />
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-3">
        <FilterChips
          label={t("columns.role")}
          value={group}
          choices={ROLE_GROUPS.map((one) => [one, t(`group.${one}`)] as const)}
          onChange={setGroup}
        />
        <FilterChips
          label={t("columns.status")}
          value={status}
          choices={STATUSES.map((one) => [one, t(`status.${one}`)] as const)}
          onChange={setStatus}
        />
      </div>
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <Card
        aria-busy={query.isPlaceholderData}
        className={cn(
          "min-w-0 gap-4 px-4 sm:px-5.5",
          query.isPlaceholderData && "opacity-60",
        )}
      >
        {!accounts ? (
          <CardPlaceholder
            rows={5}
            isError={query.isError}
            onRetry={() => void query.refetch()}
          />
        ) : accounts.length ? (
          <AccountTable accounts={accounts} onOpen={setOpenedId} />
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
      {openedId && (
        <UserSheet
          accountId={openedId}
          onClose={() => setOpenedId(null)}
          onSaved={onSaved}
        />
      )}
      {isAdding && (
        <AddAdmin
          onClose={() => setIsAdding(false)}
          onAdded={() => onSaved(t("add.done"))}
        />
      )}
    </>
  );
}

function AccountTable({
  accounts,
  onOpen,
}: {
  accounts: Account[];
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("adminUsers");
  const locale = useLocale();
  return (
    <table className="w-full text-start text-sm">
      <thead className="text-xs text-muted-foreground uppercase">
        <tr className="*:px-2 *:pb-3 *:text-start *:font-semibold">
          <th scope="col">{t("columns.name")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.role")}
          </th>
          <th scope="col">{t("columns.status")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.lastLogin")}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {accounts.map(({ id, name, role, status, lastLoginAt }) => (
          <tr key={id} className="relative *:px-2 *:py-3 hover:bg-sage/50">
            <th scope="row" className="text-start">
              <button
                type="button"
                onClick={() => onOpen(id)}
                // The whole row opens it.
                className="cursor-pointer rounded-md text-start text-[0.9375rem] font-bold break-words outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <bdi>{name}</bdi>
              </button>
              <span className="block text-[0.8125rem] font-normal text-muted-foreground md:hidden">
                {t(`role.${role}`)}
              </span>
            </th>
            <td className="max-md:hidden">
              <Badge variant="secondary">{t(`role.${role}`)}</Badge>
            </td>
            <td>
              <Badge variant={STATUS_LOOK[status]}>
                {t(`status.${status}`)}
              </Badge>
            </td>
            <td className="whitespace-nowrap text-muted-foreground max-md:hidden">
              {lastLoginAt ? formatDateTime(lastLoginAt, locale) : t("never")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
