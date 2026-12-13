"use client";

import { useMutation } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { cn } from "cn";
import { FileText, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { formatNumber } from "~/lib/format";
import { sendFile } from "~/lib/upload";
import {
  FILE_KINDS,
  type FileKind,
  isAllowedSize,
  isAllowedType,
} from "~/schemas/file";
import { useTRPC } from "~/trpc/react";

type Problem = "type" | "size" | "WRONG_FILE" | "TOO_MANY_UPLOADS" | "failed";

const getProblem = (error: unknown): Problem => {
  const message = error instanceof TRPCClientError ? error.message : "";
  return message === "WRONG_FILE" || message === "TOO_MANY_UPLOADS"
    ? message
    : "failed";
};

type FileUploadProps = {
  kind: FileKind;
  /** Empty until a file is uploaded and checked. */
  value: string;
  /** Of a file that was there before. */
  fileName?: string;
  /** Gets the file's id. For a license, what the sign-up request needs instead. */
  onChange: (value: string) => void;
  /** So a form can wait until the upload is done. */
  onBusyChange?: (isBusy: boolean) => void;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/** Uploads one file as soon as it is chosen or dropped, and shows how far it is. */
export function FileUpload({
  kind,
  value,
  fileName = "",
  onChange,
  onBusyChange,
  ...a11y
}: FileUploadProps) {
  const t = useTranslations("fileUpload");
  const locale = useLocale();
  const trpc = useTRPC();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(fileName);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  const isLicense = kind === "LICENSE";
  const start = useMutation(
    isLicense
      ? trpc.file.getLicenseUploadUrl.mutationOptions()
      : trpc.file.getUploadUrl.mutationOptions(),
  );
  const confirm = useMutation(trpc.file.confirmUpload.mutationOptions());
  const confirmLicense = useMutation(
    trpc.file.confirmLicenseUpload.mutationOptions(),
  );
  const { maxBytes, mimeTypes } = FILE_KINDS[kind];
  const limits = {
    types: mimeTypes
      .map((type) => type.split("/")[1]!.replace("jpeg", "jpg").toUpperCase())
      .join(", "),
    size: formatNumber(maxBytes / 1024 / 1024, locale),
  };
  const isBusy = progress !== null;

  async function upload(file: File | undefined) {
    if (!file || isBusy) return;
    setProblem(null);
    if (!isAllowedType(kind, file.type)) return setProblem("type");
    if (!isAllowedSize(kind, file.size)) return setProblem("size");
    onChange("");
    setName(file.name);
    setProgress(0);
    onBusyChange?.(true);
    try {
      const { url, ticket } = await start.mutateAsync({
        kind,
        mimeType: file.type,
        size: file.size,
      });
      await sendFile(url, file, setProgress);
      const confirmation = { ticket, name: file.name };
      onChange(
        isLicense
          ? (await confirmLicense.mutateAsync(confirmation)).licenseFile
          : (await confirm.mutateAsync(confirmation)).id,
      );
    } catch (error) {
      setProblem(getProblem(error));
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  }

  const percent = formatNumber(progress ?? 0, locale, { style: "percent" });
  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void upload(event.dataTransfer.files[0]);
        }}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-md border border-dashed border-ai-border bg-card p-4",
          (problem !== null || a11y["aria-invalid"]) && "border-destructive",
        )}
      >
        {value ? (
          <FileText aria-hidden className="size-5 shrink-0 text-primary" />
        ) : (
          <Upload aria-hidden className="size-5 shrink-0 text-primary" />
        )}
        <div className="min-w-0 flex-1 text-sm" aria-live="polite">
          {(isBusy || value) && name && (
            <p dir="auto" className="truncate font-semibold">
              {name}
            </p>
          )}
          <p className="text-muted-foreground">
            {isBusy
              ? progress < 1
                ? t("uploading", { percent })
                : t("checking")
              : value
                ? t("done")
                : t("hint", limits)}
          </p>
        </div>
        <Button
          {...a11y}
          type="button"
          variant="outline"
          size="sm"
          disabled={isBusy}
          onClick={() => input.current?.click()}
        >
          {t(value ? "replace" : "choose")}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          accept={mimeTypes.join(",")}
          onChange={({ target }) => {
            void upload(target.files?.[0]);
            // So the same file can be chosen again after a problem.
            target.value = "";
          }}
        />
        {isBusy && (
          <progress
            value={progress}
            aria-label={name}
            className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
          />
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {t(`problems.${problem}`, limits)}
        </p>
      )}
    </div>
  );
}
