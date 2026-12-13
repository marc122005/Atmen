"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { Plus, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FieldError } from "~/components/forms/form-field";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { AddRecord } from "~/components/records/add-record";
import { RecordDetails } from "~/components/records/record-details";
import {
  RECORD_FILTERS,
  RECORD_ICONS,
  RecordBadge,
  type RecordFilter,
  type TimelineRecord,
  useRecordTypeName,
} from "~/components/records/record-type";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDate, formatMonth } from "~/lib/format";
import { toCairo } from "~/lib/time";
import { dateRangeSchema } from "~/schemas/medical-record";
import { useTRPC } from "~/trpc/react";

const SEARCH_DELAY_MS = 300;

/** The text, once someone stops typing. */
function useDelayed(text: string) {
  const [delayed, setDelayed] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return delayed;
}

const NO_DATES = { from: "", to: "" };

export function Timeline() {
  const t = useTranslations("records");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { text, setText } = usePortalSearch();
  const [filter, setFilter] = useState<RecordFilter | null>(null);
  const [dates, setDates] = useState(NO_DATES);
  const [isAdding, setIsAdding] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [openRecord, setOpenRecord] = useState<TimelineRecord | null>(null);
  const search = useDelayed(text.trim());

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const range = dateRangeSchema.safeParse({
    from: dates.from || undefined,
    to: dates.to || undefined,
  });
  const query = useInfiniteQuery(
    trpc.medicalRecord.list.infiniteQueryOptions(
      {
        types: filter ? [...RECORD_FILTERS[filter]] : undefined,
        dates: range.data,
        search: search || undefined,
      },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        enabled: range.success,
        placeholderData: keepPreviousData,
      },
    ),
  );
  const records = query.data?.pages.flatMap(({ items }) => items);
  const isFiltered = Boolean(filter ?? (search || dates.from || dates.to));
  const showAll = () => {
    setFilter(null);
    setDates(NO_DATES);
    setText("");
  };
  const retry = () => void query.refetch();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {/* These two start working in task 3.3. */}
          <Button variant="outline" disabled>
            <Upload aria-hidden />
            {t("exportPdf")}
          </Button>
          <Button variant="outline" disabled>
            {t("requestCorrection")}
          </Button>
          <Button
            onClick={() => {
              setIsSaved(false);
              setIsAdding(true);
            }}
          >
            <Plus aria-hidden />
            {t("add")}
          </Button>
        </div>
      </div>

      {/* On phones the header has no room for it. */}
      <PortalSearch portal="patient" className="sm:hidden" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <TypeFilter value={filter} onChange={setFilter} />
        <DateFilter value={dates} onChange={setDates} isValid={range.success} />
      </div>

      {isSaved && <AuthAlert tone="success">{t("form.saved")}</AuthAlert>}

      {range.success &&
        (records ? (
          <div
            aria-busy={query.isPlaceholderData}
            className={cn(query.isPlaceholderData && "opacity-60")}
          >
            {records.length ? (
              <Months records={records} onOpen={setOpenRecord} />
            ) : (
              <Nothing
                kind={isFiltered ? "noMatch" : "empty"}
                onShowAll={showAll}
              />
            )}
            {query.isError ? (
              <LoadError onRetry={retry} />
            ) : (
              query.hasNextPage && (
                <div className="flex justify-center pt-2">
                  <Button
                    variant="outline"
                    disabled={query.isFetchingNextPage}
                    onClick={() => void query.fetchNextPage()}
                  >
                    {t("more")}
                  </Button>
                </div>
              )
            )}
          </div>
        ) : query.isError ? (
          <LoadError onRetry={retry} />
        ) : (
          <Loading />
        ))}

      {isAdding && (
        <AddRecord
          onClose={() => setIsAdding(false)}
          onSaved={() => {
            setIsAdding(false);
            setIsSaved(true);
            void queryClient.invalidateQueries({
              queryKey: trpc.medicalRecord.list.pathKey(),
            });
          }}
        />
      )}
      {openRecord && (
        <RecordDetails
          record={openRecord}
          onClose={() => setOpenRecord(null)}
        />
      )}
    </div>
  );
}

function TypeFilter({
  value,
  onChange,
}: {
  value: RecordFilter | null;
  onChange: (value: RecordFilter | null) => void;
}) {
  const t = useTranslations("records.filters");
  const choices = [null, ...(Object.keys(RECORD_FILTERS) as RecordFilter[])];
  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <Button
          key={choice ?? "all"}
          variant="secondary"
          size="sm"
          aria-pressed={choice === value}
          onClick={() => onChange(choice)}
          className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
        >
          {t(choice ?? "all")}
        </Button>
      ))}
    </div>
  );
}

function DateFilter({
  value,
  onChange,
  isValid,
}: {
  value: typeof NO_DATES;
  onChange: (value: typeof NO_DATES) => void;
  isValid: boolean;
}) {
  const t = useTranslations("records.dates");
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {(["from", "to"] as const).map((edge) => (
          <div key={edge} className="flex items-center gap-2">
            <Label htmlFor={`${id}-${edge}`} className="min-w-9">
              {t(edge)}
            </Label>
            <Input
              id={`${id}-${edge}`}
              type="date"
              value={value[edge]}
              onChange={({ target }) =>
                onChange({ ...value, [edge]: target.value })
              }
              aria-invalid={!isValid}
              aria-describedby={isValid ? undefined : `${id}-error`}
              className="h-11 w-40 bg-card"
            />
          </div>
        ))}
        {(value.from || value.to) && (
          <Button variant="ghost" size="sm" onClick={() => onChange(NO_DATES)}>
            {t("clear")}
          </Button>
        )}
      </div>
      {!isValid && <FieldError id={`${id}-error`}>{t("error")}</FieldError>}
    </div>
  );
}

function Months({
  records,
  onOpen,
}: {
  records: TimelineRecord[];
  onOpen: (record: TimelineRecord) => void;
}) {
  const locale = useLocale();
  // Already in order, so each month is one run of records.
  const months: { key: string; records: TimelineRecord[] }[] = [];
  for (const record of records) {
    const key = toCairo(record.occurredAt).date.slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.records.push(record);
    else months.push({ key, records: [record] });
  }
  return (
    <div className="flex flex-col gap-4">
      {months.map(({ key, records }) => (
        <section key={key} aria-labelledby={`month-${key}`}>
          <h2
            id={`month-${key}`}
            className="pb-3 text-sm font-bold text-muted-foreground"
          >
            {formatMonth(records[0]!.occurredAt, locale)}
          </h2>
          <ol>
            {records.map((record) => (
              <TimelineRow
                key={record.id}
                record={record}
                onOpen={() => onOpen(record)}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function TimelineRow({
  record,
  onOpen,
}: {
  record: TimelineRecord;
  onOpen: () => void;
}) {
  const t = useTranslations("records");
  const locale = useLocale();
  const getTypeName = useRecordTypeName();
  const { type, title, occurredAt, doctorName, clinic, labName } = record;
  const Icon = RECORD_ICONS[type];
  const detail = [
    labName,
    clinic && (locale === "ar" ? clinic.nameAr : clinic.nameEn),
    doctorName && t("doctor", { name: doctorName }),
    !doctorName && !clinic && t("byYou"),
    record.fileCount > 0 && t("withFiles"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex gap-3 sm:gap-4">
      <div className="flex flex-col items-center gap-1.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-sage text-primary">
          <Icon aria-hidden className="size-4.5" />
        </span>
        <span aria-hidden className="w-0.5 flex-1 bg-border" />
      </div>
      <Card className="mb-3.5 min-w-0 flex-1 flex-row flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4.5 py-3.5">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-xs font-semibold text-muted-foreground">
            {formatDate(occurredAt, locale)} · {getTypeName(type, doctorName)}
          </p>
          <h3 className="text-base font-bold break-words">
            <bdi>{title}</bdi>
          </h3>
          <p className="text-[0.8125rem] break-words text-muted-foreground">
            {detail}
          </p>
        </div>
        <div className="flex items-center">
          <RecordBadge record={record} />
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("openOne", { title })}
            onClick={onOpen}
            className="px-3 font-bold text-primary"
          >
            {t("open")}
          </Button>
        </div>
      </Card>
    </li>
  );
}

function Nothing({
  kind,
  onShowAll,
}: {
  kind: "empty" | "noMatch";
  onShowAll: () => void;
}) {
  const t = useTranslations("records");
  return (
    <Card className="items-center gap-2 px-6 py-12 text-center">
      <h2 className="text-lg">{t(`${kind}.title`)}</h2>
      <p className="text-muted-foreground">{t(`${kind}.body`)}</p>
      {kind === "noMatch" && (
        <Button variant="outline" className="mt-2" onClick={onShowAll}>
          {t("noMatch.clear")}
        </Button>
      )}
    </Card>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("records");
  return (
    <div className="flex flex-col items-start gap-3">
      <AuthAlert>{t("loadFailed")}</AuthAlert>
      <Button variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

function Loading() {
  const t = useTranslations("records");
  return (
    <div role="status" className="flex flex-col gap-3.5">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex gap-4">
          <Skeleton className="size-10 shrink-0" />
          <Skeleton className="h-21 flex-1 rounded-xl" />
        </div>
      ))}
    </div>
  );
}
