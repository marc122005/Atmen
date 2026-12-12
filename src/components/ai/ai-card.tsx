import { cn } from "cn";
import { SparklesIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";

/** The "AI" chip that marks every AI-generated text (AI-03). */
export function AiChip({ label }: { label: string }) {
  return (
    <Badge>
      <SparklesIcon aria-hidden />
      {label}
    </Badge>
  );
}

type AiCardProps = {
  title: string;
  chipLabel: string;
  /** Required: every AI answer says it is not a diagnosis, inside the card itself (AI-03). */
  disclaimer: string;
  /** Source citations. */
  sources?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

/** The only container for AI-generated content. */
export function AiCard({
  title,
  chipLabel,
  disclaimer,
  sources,
  children,
  className,
}: AiCardProps) {
  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-ai-border bg-ai p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base text-primary">{title}</h3>
        <AiChip label={chipLabel} />
      </div>
      <div className="text-sm leading-relaxed">{children}</div>
      {sources && <div className="flex flex-wrap gap-2">{sources}</div>}
      <p className="text-xs text-muted-foreground">{disclaimer}</p>
    </section>
  );
}
