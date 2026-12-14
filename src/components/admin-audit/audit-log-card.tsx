"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { FilterChips } from "~/components/admin/filter-chips";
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
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { formatDateTime } from "~/lib/format";
import { toCairo } from "~/lib/time";
import {
  AUDIT_GROUP_NAMES,
  type AuditGroup,
  auditLogSchema,
} from "~/schemas/admin-audit";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Entry = RouterOutputs["adminAudit"]["list"]["items"][number];

export function AuditLogCard() {
  const t = useTranslations("adminAudit.log");
  const trpc = useTRPC();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [group, setGroup] = useState<AuditGroup>("ALL");
  const [dates, setDates] = useState({ from: "", to: "" });

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const input = {
    group,
    search: search || undefined,
    from: dates.from || undefined,
    to: dates.to || undefined,
  };
  const isValid = auditLogSchema.safeParse(input).success;
  const query = useInfiniteQuery(
    trpc.adminAudit.list.infiniteQueryOptions(input, {
      enabled: isValid,
      getNextPageParam: ({ nextCursor }) => nextCursor,
      placeholderData: keepPreviousData,
      staleTime: 0,
    }),
  );
  const entries = query.data?.pages.flatMap(({ items }) => items);
  return (
    <Card
      aria-busy={query.isPlaceholderData}
      className={cn(
        "min-w-0 gap-4 px-4 sm:px-5.5",
        query.isPlaceholderData && "opacity-60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg">{t("title")}</h2>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock aria-hidden className="size-4" />
          {t("locked")}
        </p>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="admin" className="sm:hidden" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FilterChips
          label={t("columns.kind")}
          value={group}
          choices={AUDIT_GROUP_NAMES.map(
            (one) => [one, t(`group.${one}`)] as const,
          )}
          onChange={setGroup}
        />
        <div className="flex flex-wrap gap-2.5">
          {(["from", "to"] as const).map((end) => (
            <DayInput
              key={end}
              name={t(end)}
              value={dates[end]}
              isInvalid={!isValid}
              onChange={(date) => setDates({ ...dates, [end]: date })}
            />
          ))}
        </div>
      </div>
      {!isValid && <AuthAlert>{t("datesError")}</AuthAlert>}
      {!entries ? (
        <CardPlaceholder
          rows={6}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      ) : entries.length ? (
        <EntryTable entries={entries} />
      ) : (
        <p className="py-6 text-center text-muted-foreground">{t("noMatch")}</p>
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
  );
}

function EntryTable({ entries }: { entries: Entry[] }) {
  const t = useTranslations("adminAudit.log");
  const tRoles = useTranslations("adminUsers.role");
  const locale = useLocale();
  return (
    <table className="w-full text-start text-sm">
      <thead className="text-xs text-muted-foreground uppercase">
        <tr className="*:px-2 *:pb-3 *:text-start *:font-semibold">
          <th scope="col" className="max-md:hidden">
            {t("columns.time")}
          </th>
          <th scope="col">{t("columns.who")}</th>
          <th scope="col">{t("columns.what")}</th>
          <th scope="col" className="max-md:hidden">
            {t("columns.file")}
          </th>
          <th scope="col" className="max-lg:hidden">
            {t("columns.ip")}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {entries.map((entry) => (
          <tr key={entry.id} className="align-top *:px-2 *:py-3">
            <td className="whitespace-nowrap text-muted-foreground max-md:hidden">
              {formatDateTime(entry.createdAt, locale)}
            </td>
            <td className="break-words">
              <span className="block font-bold">
                <bdi>
                  {entry.actorName ??
                    t(entry.wasSignedIn ? "deletedAccount" : "unknown")}
                </bdi>
              </span>
              {entry.actorRole && (
                <span className="block text-muted-foreground">
                  {tRoles(entry.actorRole)}
                </span>
              )}
              <span className="block text-muted-foreground md:hidden">
                {formatDateTime(entry.createdAt, locale)}
              </span>
            </td>
            <td className="break-words">
              {t(`action.${entry.action}`)}
              {entry.wasRefused && (
                <Badge variant="destructive" className="ms-2">
                  {t("refused")}
                </Badge>
              )}
              {entry.mrn && (
                <bdi className="block text-muted-foreground md:hidden">
                  {entry.mrn}
                </bdi>
              )}
            </td>
            <td className="text-muted-foreground max-md:hidden">
              <bdi>{entry.mrn ?? "—"}</bdi>
            </td>
            <td className="text-muted-foreground max-lg:hidden">
              <bdi>{entry.ip ?? "—"}</bdi>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DayInput({
  name,
  value,
  isInvalid,
  onChange,
}: {
  name: string;
  value: string;
  isInvalid: boolean;
  onChange: (date: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{name}</Label>
      <Input
        id={id}
        type="date"
        value={value}
        max={toCairo(new Date()).date}
        aria-invalid={isInvalid}
        onChange={({ target }) => onChange(target.value)}
      />
    </div>
  );
}
