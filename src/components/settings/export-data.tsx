"use client";

import { useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SettingRow } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { downloadFile } from "~/lib/download";
import { useTRPC } from "~/trpc/react";

/** Everything about the patient in one zip (PRIV-07). Made in the browser, so nothing is kept anywhere. */
export function ExportDataRow() {
  const t = useTranslations("settings.privacy.export");
  const locale = useLocale();
  const trpc = useTRPC();
  // Neither is kept: it is the whole file.
  const { mutateAsync: getData } = useMutation(
    trpc.patient.exportData.mutationOptions({ gcTime: 0 }),
  );
  const { mutateAsync: getLink } = useMutation(
    trpc.file.getViewUrl.mutationOptions({ gcTime: 0 }),
  );
  const { mutate, isPending, isError, isSuccess } = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      const [{ strToU8, zipSync }, { json, pdf, files }] = await Promise.all([
        import("fflate"),
        getData({ locale }),
      ]);
      const content: Parameters<typeof zipSync>[0] = {
        "data.json": strToU8(json),
        "records.pdf": Uint8Array.from(atob(pdf), (sign) => sign.charCodeAt(0)),
      };
      // One by one: a link only works for a few minutes.
      for (const { id: fileId, path } of files) {
        const { url } = await getLink({ fileId });
        const response = await fetch(url);
        // Without it the copy wouldn't be everything.
        if (!response.ok) throw new Error("A file could not be loaded");
        content[path] = new Uint8Array(await response.arrayBuffer());
      }
      // Scans and PDFs don't get smaller.
      downloadFile(zipSync(content, { level: 1 }), {
        type: "application/zip",
        kind: "data",
        extension: "zip",
      });
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <SettingRow title={t("title")} detail={t("detail")}>
        <Button variant="outline" disabled={isPending} onClick={() => mutate()}>
          <Download aria-hidden />
          {t(isPending ? "working" : "start")}
        </Button>
      </SettingRow>
      {isError && <AuthAlert>{t("failed")}</AuthAlert>}
      {isSuccess && <AuthAlert tone="success">{t("done")}</AuthAlert>}
    </div>
  );
}
