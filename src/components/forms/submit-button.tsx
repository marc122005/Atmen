import { LoaderCircle } from "lucide-react";
import type * as React from "react";

import { Button } from "~/components/ui/button";

/** Can't be pressed again while sending (UI-12). */
export function SubmitButton({
  isSending,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { isSending: boolean }) {
  return (
    <Button
      type="submit"
      size="lg"
      disabled={isSending}
      aria-busy={isSending}
      {...props}
    >
      {isSending && <LoaderCircle aria-hidden className="animate-spin" />}
      {children}
    </Button>
  );
}
