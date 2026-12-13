"use client";

import { useMutation } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { Button } from "~/components/ui/button";
import { toCairo } from "~/lib/time";
import { useTRPC } from "~/trpc/react";

function download(pdf: string) {
  const content = Uint8Array.from(atob(pdf), (sign) => sign.charCodeAt(0));
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/pdf" }),
  );
  const link = document.createElement("a");
  link.href = url;
  // No name in it: people send and save files without looking (PRIV-04).
  link.download = `atmen-records-${toCairo(new Date()).date}.pdf`;
  link.click();
  // Not at once: the browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads everything in the timeline as a PDF, in the language of the page. */
export function ExportButton() {
  const t = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const { mutate, isPending, isError } = useMutation(
    trpc.medicalRecord.export.mutationOptions({
      onSuccess: ({ pdf }) => download(pdf),
      // The whole file, so it isn't kept.
      gcTime: 0,
    }),
  );
  return (
    <>
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => mutate({ locale })}
      >
        <Upload aria-hidden />
        {t(isPending ? "exporting" : "exportPdf")}
      </Button>
      {isError && (
        <div className="order-last basis-full">
          <AuthAlert>{t("exportFailed")}</AuthAlert>
        </div>
      )}
    </>
  );
}
