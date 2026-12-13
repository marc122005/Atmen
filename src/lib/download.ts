import { toCairo } from "~/lib/time";

/** Saves a PDF from the server (base64) on the device. */
export function downloadPdf(pdf: string, kind: "records" | "emergency-card") {
  const content = Uint8Array.from(atob(pdf), (sign) => sign.charCodeAt(0));
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/pdf" }),
  );
  const link = document.createElement("a");
  link.href = url;
  // No name in it: people send and save files without looking (PRIV-04).
  link.download = `atmen-${kind}-${toCairo(new Date()).date}.pdf`;
  link.click();
  // Not at once: the browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
