"use client";

import { useMutation } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { Button } from "~/components/ui/button";
import { downloadPdf } from "~/lib/download";
import { useTRPC } from "~/trpc/react";

/** Downloads everything in the timeline as a PDF, in the language of the page. */
export function ExportButton({ patientId }: { patientId?: string }) {
  const t = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const { mutate, isPending, isError } = useMutation(
    trpc.medicalRecord.export.mutationOptions({
      onSuccess: ({ pdf }) => downloadPdf(pdf, "records"),
      // The whole file, so it isn't kept.
      gcTime: 0,
    }),
  );
  return (
    <>
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => mutate({ patientId, locale })}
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
