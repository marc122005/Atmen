import { useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useTranslations } from "next-intl";

import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type InvoiceRow =
  RouterOutputs["clinicInvoice"]["list"]["items"][number];

/** Loads the invoices again, and everything that counts their money. */
export function useRefreshInvoices() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      [
        trpc.clinicInvoice.pathKey(),
        trpc.clinicFinance.pathKey(),
        trpc.clinicOverview.pathKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  };
}

/** What went wrong with a change of an invoice, in words. Null when nothing did. */
export function useInvoiceError() {
  const t = useTranslations("clinicFinance.errors");
  return (error: unknown) => {
    if (!error) return null;
    const message = error instanceof TRPCClientError ? error.message : "";
    if (message === "CREDIT_TOO_HIGH") return t("creditTooHigh");
    if (message === "TOTAL_TOO_HIGH") return t("totalTooHigh");
    return t(message === "INVOICE_CHANGED" ? "changed" : "failed");
  };
}

const LOOK = {
  DRAFT: "secondary",
  ISSUED: "warning",
  PARTIALLY_PAID: "warning",
  PAID: "default",
  VOID: "secondary",
} as const;

/** How the state of an invoice looks, and its name in `clinicFinance.status`. */
export const getInvoiceState = ({
  status,
  isLate,
}: Pick<InvoiceRow, "status" | "isLate">) =>
  isLate
    ? ({ name: "LATE", look: "destructive" } as const)
    : { name: status, look: LOOK[status] };
