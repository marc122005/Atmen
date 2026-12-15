"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FinanceReport } from "~/components/clinic-finance/finance-report";
import { InvoiceSheet } from "~/components/clinic-finance/invoice-sheet";
import { NewInvoiceSheet } from "~/components/clinic-finance/new-invoice-sheet";
import {
  getInvoiceState,
  type InvoiceRow,
} from "~/components/clinic-finance/use-invoices";
import { VisitInvoice } from "~/components/clinic-finance/visit-invoice";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { useDelayed } from "~/components/records/use-delayed";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { formatDate, formatMoney } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { INVOICE_FILTERS, type InvoiceFilter } from "~/schemas/clinic-invoice";
import { useTRPC } from "~/trpc/react";

const FINANCE = PORTALS.clinic.finance;
const toInvoice = (id: string) => `${FINANCE}?invoice=${id}`;

/** The invoices of one branch. The owner also sees what it earns and spends. */
export function FinanceScreen({
  branchId,
  hasReport,
  visitId,
  invoiceId,
}: {
  branchId: string;
  hasReport: boolean;
  /** A visit that was just completed. Its invoice is made and opened. */
  visitId?: string;
  /** Open from the start. */
  invoiceId?: string;
}) {
  const t = useTranslations("clinicFinance");
  const tPages = useTranslations("portals.clinic");
  const trpc = useTRPC();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [filter, setFilter] = useState<InvoiceFilter>("UNPAID");
  const [billedVisitId, setBilledVisitId] = useState(visitId ?? null);
  const [openId, setOpenId] = useState(invoiceId ?? null);
  const [adding, setAdding] = useState<{ visitId?: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const query = useInfiniteQuery(
    trpc.clinicInvoice.list.infiniteQueryOptions(
      { branchId, filter, search: search || undefined },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
        // Others at the desk change them too.
        staleTime: 0,
      },
    ),
  );
  /** Also in the address, so a refresh shows the same invoice and doesn't start again with the visit. */
  const show = (id: string | null) => {
    setOpenId(id);
    window.history.replaceState(null, "", id ? toInvoice(id) : FINANCE);
  };

  const invoices = query.data?.pages.flatMap(({ items }) => items);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl tracking-tight">{tPages("finance")}</h1>
        <Button
          size="lg"
          onClick={() => {
            setMessage(null);
            setAdding({});
          }}
        >
          <Plus aria-hidden />
          {t("new")}
        </Button>
      </div>
      {billedVisitId && (
        <VisitInvoice
          appointmentId={billedVisitId}
          onReady={(id) => {
            setBilledVisitId(null);
            show(id);
          }}
          onChoose={() => {
            setAdding({ visitId: billedVisitId });
            setBilledVisitId(null);
            show(null);
          }}
        />
      )}
      {hasReport && <FinanceReport branchId={branchId} />}
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="clinic" className="sm:hidden" />
      {message && <AuthAlert tone="success">{message}</AuthAlert>}
      <SettingsCard
        title={t("list")}
        badge={
          <div
            role="group"
            aria-label={t("show")}
            className="flex flex-wrap gap-2"
          >
            {INVOICE_FILTERS.map((choice) => (
              <Button
                key={choice}
                variant="outline"
                aria-pressed={choice === filter}
                onClick={() => setFilter(choice)}
                className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
              >
                {t(`filter.${choice}`)}
              </Button>
            ))}
          </div>
        }
      >
        {!invoices ? (
          <CardPlaceholder
            rows={5}
            isError={query.isError}
            onRetry={() => void query.refetch()}
          />
        ) : invoices.length ? (
          <ul
            aria-busy={query.isPlaceholderData}
            className={cn(
              "flex flex-col divide-y",
              query.isPlaceholderData && "opacity-60",
            )}
          >
            {invoices.map((invoice) => (
              <InvoiceLine
                key={invoice.id}
                invoice={invoice}
                onOpen={() => {
                  setMessage(null);
                  show(invoice.id);
                }}
              />
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted-foreground">
            {t(search ? "noMatch" : `empty.${filter}`)}
          </p>
        )}
        {invoices && query.isError ? (
          <CardPlaceholder
            rows={1}
            isError
            onRetry={() => void query.refetch()}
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
      </SettingsCard>
      {openId && (
        <InvoiceSheet
          invoiceId={openId}
          onClose={() => show(null)}
          onCancelled={(text) => {
            show(null);
            setMessage(text);
          }}
        />
      )}
      {adding && (
        <NewInvoiceSheet
          branchId={branchId}
          visitId={adding.visitId}
          onClose={() => setAdding(null)}
          onCreated={(id) => {
            setAdding(null);
            show(id);
          }}
        />
      )}
    </div>
  );
}

function InvoiceLine({
  invoice,
  onOpen,
}: {
  invoice: InvoiceRow;
  onOpen: () => void;
}) {
  const t = useTranslations("clinicFinance");
  const locale = useLocale();
  const { number, patientName, totalPiasters, dueAt, paidAt } = invoice;
  const { name, look } = getInvoiceState(invoice);
  const when = paidAt
    ? t("paidOn", { date: formatDate(paidAt, locale) })
    : dueAt && t("dueOn", { date: formatDate(dueAt, locale) });
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md px-2 py-2.5 text-start outline-none hover:bg-sage/50 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0">
          <span className="block font-bold break-words">
            <bdi>{patientName}</bdi>
          </span>
          <span className="block text-[0.8125rem] text-muted-foreground">
            <bdi>{number}</bdi>
            {when && ` · ${when}`}
          </span>
        </span>
        <span className="flex items-center gap-2.5">
          <span className="font-bold">
            {formatMoney(totalPiasters, locale)}
          </span>
          <Badge variant={look}>{t(`status.${name}`)}</Badge>
        </span>
      </button>
    </li>
  );
}
