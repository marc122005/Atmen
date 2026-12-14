"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { BarChart } from "~/components/charts/bar-chart";
import { Tile } from "~/components/charts/tile";
import { ExpensesCard } from "~/components/clinic-finance/expenses-card";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { downloadFile } from "~/lib/download";
import {
  formatDayRange,
  formatMoney,
  formatNumber,
  formatShortMonth,
} from "~/lib/format";
import { movePeriod } from "~/lib/schedule-range";
import { addDays, fromCairoLocal, toCairo } from "~/lib/time";
import { financePeriodSchema } from "~/schemas/clinic-finance";
import { useTRPC } from "~/trpc/react";

const PIASTERS_PER_POUND = 100;
const CATEGORIES_NAMED = 3;

const noon = (date: string) => fromCairoLocal(date, "12:00");

/** What a branch earned and spent in a period. Only for the owner. */
export function FinanceReport({ branchId }: { branchId: string }) {
  const t = useTranslations("clinicFinance.report");
  const locale = useLocale();
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  const monthStart = `${today.slice(0, 8)}01`;
  const periods = {
    thisMonth: { from: monthStart, to: today },
    lastMonth: {
      from: movePeriod("month", today, -1),
      to: addDays(monthStart, -1),
    },
  };
  const [typed, setTyped] = useState(periods.thisMonth);
  // While someone is typing dates, what was there stays.
  const [period, setPeriod] = useState(typed);
  const isPeriod = (dates: typeof typed) =>
    financePeriodSchema.safeParse({ branchId, ...dates }).success;
  const choose = (next: typeof typed) => {
    setTyped(next);
    if (isPeriod(next)) setPeriod(next);
  };
  const isValid = isPeriod(typed);
  const { data, isError, isPlaceholderData, refetch } = useQuery(
    trpc.clinicFinance.report.queryOptions(
      { branchId, ...period },
      { staleTime: 0, placeholderData: keepPreviousData },
    ),
  );
  const download = useMutation(
    trpc.clinicFinance.export.mutationOptions({
      onSuccess: ({ csv }) =>
        downloadFile(csv, {
          type: "text/csv;charset=utf-8",
          kind: "finance",
          extension: "csv",
        }),
      gcTime: 0,
    }),
  );

  const money = (piasters: number | undefined) => {
    if (piasters !== undefined) return formatMoney(piasters, locale);
    return isError ? null : undefined;
  };
  const change = data?.incomeChange ?? null;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-2xl tracking-tight">
          {formatDayRange(noon(period.from), noon(period.to), locale)}
        </h2>
        <div className="flex flex-wrap items-end gap-2.5">
          {(["thisMonth", "lastMonth"] as const).map((name) => (
            <Button
              key={name}
              variant="outline"
              aria-pressed={
                typed.from === periods[name].from &&
                typed.to === periods[name].to
              }
              onClick={() => choose(periods[name])}
              className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
            >
              {t(name)}
            </Button>
          ))}
          {(["from", "to"] as const).map((end) => (
            <DateInput
              key={end}
              name={t(end)}
              value={typed[end]}
              max={today}
              isInvalid={!isValid}
              onChange={(date) => choose({ ...typed, [end]: date })}
            />
          ))}
          <Button
            variant="outline"
            disabled={download.isPending || !isValid}
            onClick={() => download.mutate({ branchId, locale, ...period })}
          >
            <Download aria-hidden />
            {t(download.isPending ? "making" : "download")}
          </Button>
        </div>
      </div>
      {!isValid && <AuthAlert>{t("periodError")}</AuthAlert>}
      {download.isError && <AuthAlert>{t("downloadFailed")}</AuthAlert>}
      <dl
        aria-busy={isPlaceholderData}
        className={cn(
          "grid gap-4 sm:grid-cols-2 xl:grid-cols-4",
          isPlaceholderData && "opacity-60",
        )}
      >
        <Tile
          name={t("income")}
          value={money(data?.income)}
          detail={
            change === null || !data
              ? null
              : t("change", {
                  change: `${change > 0 ? "+" : ""}${change}%`,
                  count: data.days,
                })
          }
        />
        <Tile
          name={t("expenses")}
          value={money(data?.expenses)}
          detail={
            data?.byCategory
              .slice(0, CATEGORIES_NAMED)
              .map(({ category }) => t(`category.${category}`))
              .join(" · ") ?? null
          }
        />
        <Tile
          name={t("profit")}
          value={money(data?.profit)}
          detail={
            data && data.income > 0
              ? t("margin", {
                  margin: Math.round((data.profit / data.income) * 100),
                })
              : null
          }
          isUrgent={!!data && data.profit < 0}
        />
        <Tile
          name={t("unpaid")}
          value={money(data?.unpaid.amount)}
          detail={data ? t("invoices", { count: data.unpaid.count }) : null}
          isUrgent={!!data && data.unpaid.count > 0}
        />
      </dl>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <SettingsCard title={t("byMonth")}>
          {data ? (
            <BarChart
              bars={data.months.map(({ first, income }) => ({
                id: first,
                name: formatShortMonth(noon(first), locale),
                value: income,
                text: formatNumber(income / PIASTERS_PER_POUND, locale, {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }),
                isCurrent: first === monthStart,
              }))}
            />
          ) : (
            <CardPlaceholder
              rows={3}
              isError={isError}
              onRetry={() => void refetch()}
            />
          )}
        </SettingsCard>
        <ExpensesCard branchId={branchId} period={period} />
      </div>
    </div>
  );
}

function DateInput({
  name,
  value,
  max,
  isInvalid,
  onChange,
}: {
  name: string;
  value: string;
  max: string;
  isInvalid: boolean;
  onChange: (date: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs">
        {name}
      </Label>
      <Input
        id={id}
        type="date"
        max={max}
        value={value}
        aria-invalid={isInvalid}
        onChange={({ target }) => onChange(target.value)}
        className="h-11 w-40"
      />
    </div>
  );
}
