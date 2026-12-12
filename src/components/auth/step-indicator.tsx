import { cn } from "cn";
import { useTranslations } from "next-intl";

/** Details, then confirming the email. */
const TOTAL = 2;

export function StepIndicator({ step }: { step: number }) {
  const t = useTranslations("auth.signUp");
  return (
    <div className="flex items-center gap-1.5">
      {Array.from({ length: TOTAL }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={cn(
            "h-1.5 w-6.5 rounded-full",
            index < step ? "bg-primary" : "bg-border",
          )}
        />
      ))}
      <span className="text-xs font-semibold text-muted-foreground">
        {t("step", { step, total: TOTAL })}
      </span>
    </div>
  );
}
