import { cn } from "cn";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";

export function SettingsCard({
  title,
  badge,
  className,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <Card
      role="region"
      aria-labelledby={id}
      className={cn("gap-5 px-5.5", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-lg">
          {title}
        </h2>
        {badge}
      </div>
      {children}
    </Card>
  );
}

/** What a card shows until its data is there, or when it can't be loaded (UI-10). */
export function CardPlaceholder({
  rows,
  isError,
  onRetry,
}: {
  rows: number;
  isError: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("settings");
  if (isError)
    return (
      <div className="flex flex-col items-start gap-3">
        <AuthAlert>{t("loadFailed")}</AuthAlert>
        <Button variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-12" />
      ))}
    </div>
  );
}

/** A name and a short explanation, with its control at the end of the line. */
export function SettingRow({
  title,
  detail,
  titleId,
  detailId,
  children,
}: {
  title: React.ReactNode;
  detail?: React.ReactNode;
  titleId?: string;
  detailId?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <div className="min-w-0">
        <p id={titleId} className="text-[0.9375rem] font-bold break-words">
          {title}
        </p>
        {detail && (
          <p
            id={detailId}
            className="text-[0.8125rem] break-words text-muted-foreground"
          >
            {detail}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

type SwitchRowProps = {
  title: string;
  detail: string;
} & Pick<
  React.ComponentProps<typeof Switch>,
  "checked" | "disabled" | "onCheckedChange"
>;

export function SwitchRow({ title, detail, ...props }: SwitchRowProps) {
  const id = useId();
  const [titleId, detailId] = [`${id}-title`, `${id}-detail`];
  return (
    <SettingRow {...{ title, detail, titleId, detailId }}>
      <Switch
        aria-labelledby={titleId}
        aria-describedby={detailId}
        {...props}
      />
    </SettingRow>
  );
}

/** A setting from the design that nothing uses yet. */
export function ComingSoonRow({
  title,
  detail,
}: Pick<SwitchRowProps, "title" | "detail">) {
  const t = useTranslations("settings");
  const id = useId();
  return (
    <SettingRow
      titleId={id}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {title}
          <Badge variant="secondary">{t("comingSoon")}</Badge>
        </span>
      }
      detail={detail}
    >
      <Switch aria-labelledby={id} checked={false} disabled />
    </SettingRow>
  );
}
