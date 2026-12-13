import { BadgeCheck, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "~/components/ui/badge";
import { formatNumber } from "~/lib/format";

/** Only for doctors from the directory: all of them are approved (UI-15). */
export function VerifiedBadge() {
  const t = useTranslations("directory");
  return (
    <Badge>
      <BadgeCheck aria-hidden />
      {t("verified")}
    </Badge>
  );
}

/** "★ 4.9 (212)" */
export function Rating({
  ratingAvg,
  ratingCount,
}: {
  ratingAvg: number;
  ratingCount: number;
}) {
  const t = useTranslations("directory");
  const locale = useLocale();
  if (!ratingCount) return <span>{t("noReviews")}</span>;
  const rating = formatNumber(ratingAvg, locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Star aria-hidden className="size-3.5 fill-current text-primary" />
      <span aria-hidden>
        {rating} ({formatNumber(ratingCount, locale)})
      </span>
      <span className="sr-only">
        {t("rating", { rating, count: ratingCount })}
      </span>
    </span>
  );
}
