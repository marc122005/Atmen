import { cn } from "cn";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "~/components/ui/badge";

/** The "AI" chip that marks every AI-generated text (AI-03). */
export function AiChip() {
  const t = useTranslations("ai");
  return (
    <Badge>
      <SparklesIcon aria-hidden />
      {t("chip")}
    </Badge>
  );
}

type AiCardProps = {
  title: string;
  /** Source citations. */
  sources?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

/** The only container for AI-generated content. It always says that this is not a diagnosis (AI-03). */
export function AiCard({ title, sources, children, className }: AiCardProps) {
  const t = useTranslations("ai");
  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-ai-border bg-ai p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base text-primary">{title}</h3>
        <AiChip />
      </div>
      <div className="text-sm leading-relaxed">{children}</div>
      {sources && <div className="flex flex-wrap gap-2">{sources}</div>}
      <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
    </section>
  );
}
