import "server-only";

import { QRCodeSVG } from "qrcode.react";
import type { ReactElement, ReactNode } from "react";

type Drawing = ReactElement<{
  viewBox: string;
  children: (ReactElement<{ d?: string }> | null | undefined | false)[];
}>;
/** What `forwardRef` returns. */
type Drawable = {
  render: (props: object, ref: null) => Drawing;
};

/**
 * The shape of a QR code, for a PDF. The library can only draw one as an SVG for a page, which a PDF
 * doesn't know, so this takes the shape out of that. Level M still reads when a part is dirty.
 *
 * It uses hooks, so it only works as a component inside a PDF, and needs the same React as the PDF: see
 * `serverExternalPackages` in next.config.ts.
 */
export function QrPath({
  value,
  children,
}: {
  value: string;
  children: (shape: { path: string; cells: number }) => ReactNode;
}) {
  const { props } = (QRCodeSVG as unknown as Drawable).render(
    { value, level: "M", marginSize: 0 },
    null,
  );
  // The last path is the dark squares. The one before is the background.
  const path = props.children
    .flatMap((child) => (child ? (child.props.d ?? []) : []))
    .at(-1);
  const cells = Number(props.viewBox.split(" ")[2]);
  if (!path || !cells) throw new Error("No QR code was drawn");
  return children({ path, cells });
}
