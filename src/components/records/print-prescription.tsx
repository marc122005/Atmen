"use client";

import { useMutation } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { Button } from "~/components/ui/button";
import { downloadPdf } from "~/lib/download";
import { useTRPC } from "~/trpc/react";

/** A prescription from a doctor on Atmen as a PDF to print, in the language of the page. */
export function PrintPrescription({ recordId }: { recordId: string }) {
  const t = useTranslations("prescription");
  const locale = useLocale();
  const trpc = useTRPC();
  const { mutate, isPending, isError } = useMutation(
    trpc.medicalRecord.printPrescription.mutationOptions({
      onSuccess: ({ pdf }) => downloadPdf(pdf, "prescription"),
      // Medical, so it isn't kept.
      gcTime: 0,
    }),
  );
  return (
    <>
      {isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => mutate({ recordId, locale })}
      >
        <Printer aria-hidden />
        {t(isPending ? "making" : "print")}
      </Button>
    </>
  );
}
