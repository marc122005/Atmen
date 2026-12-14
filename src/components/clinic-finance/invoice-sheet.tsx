"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  getInvoiceState,
  useInvoiceError,
  useRefreshInvoices,
} from "~/components/clinic-finance/use-invoices";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { LOCALES } from "~/i18n/config";
import { downloadPdf } from "~/lib/download";
import { formatDate, formatMoney } from "~/lib/format";
import {
  type CreditDetails,
  creditFormSchema,
  DESK_METHODS,
} from "~/schemas/clinic-invoice";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Invoice = RouterOutputs["clinicInvoice"]["get"];

/** One invoice: print it, take the money, or correct it. */
export function InvoiceSheet({
  invoiceId,
  onClose,
  onCancelled,
}: {
  invoiceId: string;
  onClose: () => void;
  onCancelled: (message: string) => void;
}) {
  const t = useTranslations("clinicFinance");
  const trpc = useTRPC();
  const {
    data: invoice,
    isError,
    refetch,
  } = useQuery(
    trpc.clinicInvoice.get.queryOptions({ invoiceId }, { staleTime: 0 }),
  );
  return (
    <RecordSheet
      title={invoice ? <bdi>{invoice.number}</bdi> : t("invoice")}
      description={invoice ? <bdi>{invoice.patientName}</bdi> : t("loading")}
      onClose={onClose}
    >
      {invoice ? (
        <>
          <Details invoice={invoice} />
          <Print invoiceId={invoiceId} />
          {invoice.status === "PAID" ? (
            <Credit
              // Empty again after each one.
              key={invoice.creditedPiasters}
              invoice={invoice}
            />
          ) : (
            <Pay invoice={invoice} onCancelled={onCancelled} />
          )}
        </>
      ) : (
        <CardPlaceholder
          rows={5}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </RecordSheet>
  );
}

function Details({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("clinicFinance");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const getName = useLocalName();
  const { visit, issuedAt, dueAt, paidAt, items, creditNotes } = invoice;
  const { name, look } = getInvoiceState(invoice);
  const left = invoice.totalPiasters - invoice.paidPiasters;
  const facts = [
    visit && [t("pdf.doctor"), tRecords("doctor", { name: visit.doctorName })],
    visit && [t("pdf.visit"), formatDate(visit.startsAt, locale)],
    issuedAt && [t("pdf.issued"), formatDate(issuedAt, locale)],
    paidAt
      ? [t("pdf.paidOn"), formatDate(paidAt, locale)]
      : dueAt && [t("pdf.due"), formatDate(dueAt, locale)],
    invoice.payments.length > 0 && [
      t("paidWith"),
      invoice.payments.map(({ method }) => t(`method.${method}`)).join(", "),
    ],
  ].filter((fact) => !!fact);
  return (
    <>
      <Badge variant={look}>{t(`status.${name}`)}</Badge>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y border-y">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-4 py-2.5"
            >
              <span className="min-w-0 break-words">
                <bdi>{getName(item)}</bdi>
                {item.quantity > 1 && (
                  <span className="text-muted-foreground">
                    {` × ${item.quantity}`}
                  </span>
                )}
              </span>
              <span className="shrink-0">
                {formatMoney(item.totalPiasters, locale)}
              </span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-4 text-lg font-bold">
          <span>{t("pdf.total")}</span>
          <span>{formatMoney(invoice.totalPiasters, locale)}</span>
        </p>
        {left > 0 && invoice.paidPiasters > 0 && (
          <p className="flex justify-between gap-4 font-bold">
            <span>{t("pdf.left")}</span>
            <span>{formatMoney(left, locale)}</span>
          </p>
        )}
      </div>
      {creditNotes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-base">{t("pdf.creditNotes")}</h3>
          <ul className="flex flex-col divide-y border-y">
            {creditNotes.map((note) => (
              <li key={note.id} className="py-2.5 text-sm">
                <p className="flex justify-between gap-4 font-bold">
                  <span>{formatDate(note.createdAt, locale)}</span>
                  <span>{formatMoney(note.amountPiasters, locale)}</span>
                </p>
                <p className="break-words text-muted-foreground">
                  <bdi>{note.reason}</bdi>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** In either language, because the patient may read another one than the desk. */
function Print({ invoiceId }: { invoiceId: string }) {
  const t = useTranslations("clinicFinance.print");
  const trpc = useTRPC();
  const { mutate, isPending, isError, variables } = useMutation(
    trpc.clinicInvoice.print.mutationOptions({
      onSuccess: ({ pdf }) => downloadPdf(pdf, "invoice"),
      gcTime: 0,
    }),
  );
  return (
    <div className="flex flex-col gap-2.5">
      {isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <div className="flex flex-wrap gap-2.5">
        {LOCALES.map((locale) => (
          <Button
            key={locale}
            variant="outline"
            disabled={isPending}
            onClick={() => mutate({ invoiceId, locale })}
          >
            <Printer aria-hidden />
            {t(isPending && variables.locale === locale ? "making" : locale)}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Pay({
  invoice: { id: invoiceId, number, totalPiasters, paidPiasters },
  onCancelled,
}: {
  invoice: Invoice;
  onCancelled: (message: string) => void;
}) {
  const t = useTranslations("clinicFinance");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshInvoices();
  const getError = useInvoiceError();
  const [asking, setAsking] = useState<
    (typeof DESK_METHODS)[number] | "cancel" | null
  >(null);
  const pay = useMutation(
    trpc.clinicInvoice.pay.mutationOptions({
      onSuccess: () => setAsking(null),
      onSettled: refresh,
    }),
  );
  const cancel = useMutation(
    trpc.clinicInvoice.cancel.mutationOptions({
      onSuccess: () => onCancelled(t("cancel.done", { number })),
      onSettled: refresh,
    }),
  );
  const open = (next: typeof asking) => {
    pay.reset();
    cancel.reset();
    setAsking(next);
  };
  return (
    <div className="flex flex-col gap-2.5">
      {DESK_METHODS.map((method, index) => (
        <Button
          key={method}
          variant={index === 0 ? "default" : "outline"}
          onClick={() => open(method)}
        >
          {t(`pay.${method}`)}
        </Button>
      ))}
      {paidPiasters === 0 && (
        <Button
          variant="ghost"
          className="text-destructive"
          onClick={() => open("cancel")}
        >
          {t("cancel.open")}
        </Button>
      )}
      {asking === "cancel" ? (
        <ConfirmDialog
          title={t("cancel.title", { number })}
          body={t("cancel.body")}
          confirm={t("cancel.open")}
          failed={getError(cancel.error)}
          isSending={cancel.isPending}
          onConfirm={() => cancel.mutate({ invoiceId })}
          onClose={() => setAsking(null)}
        />
      ) : (
        asking && (
          <ConfirmDialog
            title={t("pay.title", {
              amount: formatMoney(totalPiasters - paidPiasters, locale),
            })}
            body={t("pay.body")}
            confirm={t(`pay.${asking}`)}
            failed={getError(pay.error)}
            isSending={pay.isPending}
            onConfirm={() => pay.mutate({ invoiceId, method: asking })}
            onClose={() => setAsking(null)}
          />
        )
      )}
    </div>
  );
}

/** A paid invoice isn't changed. What was wrong is given back, and written down next to it (PAY-05). */
function Credit({
  invoice: { id: invoiceId, paidPiasters, creditedPiasters },
}: {
  invoice: Invoice;
}) {
  const t = useTranslations("clinicFinance.credit");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshInvoices();
  const getError = useInvoiceError();
  const [isOpen, setIsOpen] = useState(false);
  const credit = useMutation(
    trpc.clinicInvoice.credit.mutationOptions({ onSettled: refresh }),
  );
  const { control, handleSubmit } = useForm<
    z.input<typeof creditFormSchema>,
    unknown,
    CreditDetails
  >({
    resolver: zodResolver(creditFormSchema),
    defaultValues: { amountPiasters: "", reason: "" },
  });
  const left = paidPiasters - creditedPiasters;
  if (left === 0) return null;
  if (!isOpen)
    return (
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        {t("open")}
      </Button>
    );
  return (
    <form
      noValidate
      onSubmit={handleSubmit((details) =>
        credit.mutate({ invoiceId, creditedPiasters, ...details }),
      )}
      className="flex flex-col gap-4"
    >
      <div>
        <h3 className="text-base">{t("open")}</h3>
        <p className="text-sm text-muted-foreground">
          {t("body", { amount: formatMoney(left, locale) })}
        </p>
      </div>
      <TextField
        control={control}
        name="amountPiasters"
        inputMode="decimal"
        autoComplete="off"
        isLatin
        label={t("amount")}
        error={t("amountError")}
      />
      <TextField
        control={control}
        name="reason"
        maxLength={300}
        autoComplete="off"
        label={t("reason")}
        error={t("reasonError")}
      />
      {credit.isError && <AuthAlert>{getError(credit.error)}</AuthAlert>}
      <SubmitButton isSending={credit.isPending}>{t("confirm")}</SubmitButton>
    </form>
  );
}
