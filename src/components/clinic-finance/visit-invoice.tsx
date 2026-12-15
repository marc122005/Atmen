"use client";

import { useMutation } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useRefreshInvoices } from "~/components/clinic-finance/use-invoices";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useTRPC } from "~/trpc/react";

/**
 * Makes the invoice of a visit that was just completed, as soon as the page opens. The server gives the same
 * one when it is asked again, so a refresh or another try never bills twice.
 */
export function VisitInvoice({
  appointmentId,
  onReady,
  onChoose,
}: {
  appointmentId: string;
  onReady: (invoiceId: string) => void;
  /** The visit has no fee, so someone has to choose what is on the invoice. */
  onChoose: () => void;
}) {
  const t = useTranslations("clinicFinance.automatic");
  const trpc = useTRPC();
  const refresh = useRefreshInvoices();
  const { mutate, isError } = useMutation(
    trpc.clinicInvoice.createForVisit.mutationOptions({
      onSuccess: ({ id }) => onReady(id),
      onError: (error) => {
        if (error instanceof TRPCClientError && error.message === "NO_FEE")
          onChoose();
      },
      onSettled: refresh,
    }),
  );
  const isStarted = useRef(false);
  useEffect(() => {
    if (isStarted.current) return;
    isStarted.current = true;
    mutate({ appointmentId });
  }, [mutate, appointmentId]);

  return (
    <Card className="gap-4 border-t-4 border-t-primary px-5.5">
      {isError ? (
        <>
          <AuthAlert>{t("failed")}</AuthAlert>
          <div className="flex flex-wrap gap-2.5">
            <Button onClick={() => mutate({ appointmentId })}>
              {t("retry")}
            </Button>
            <Button variant="outline" onClick={onChoose}>
              {t("byHand")}
            </Button>
          </div>
        </>
      ) : (
        <p role="status" className="flex items-center gap-3">
          <LoaderCircle aria-hidden className="animate-spin text-primary" />
          {t("making")}
        </p>
      )}
    </Card>
  );
}
