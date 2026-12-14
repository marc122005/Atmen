import { toCairo } from "~/lib/time";

/**
 * Saves a file on the device. No name of a person in `kind`: people send and save files without looking
 * (PRIV-04).
 */
export function downloadFile(
  content: BlobPart,
  { type, kind, extension }: { type: string; kind: string; extension: string },
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `atmen-${kind}-${toCairo(new Date()).date}.${extension}`;
  link.click();
  // Not at once: the browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Saves a PDF from the server (base64) on the device. */
export const downloadPdf = (
  pdf: string,
  kind: "records" | "emergency-card" | "prescription" | "invoice",
) =>
  downloadFile(
    Uint8Array.from(atob(pdf), (sign) => sign.charCodeAt(0)),
    { type: "application/pdf", kind, extension: "pdf" },
  );
