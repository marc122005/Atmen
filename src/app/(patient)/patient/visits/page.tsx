import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Button } from "~/components/ui/button";
import { VisitsScreen } from "~/components/visits/visits-screen";
import { PORTALS } from "~/lib/portals";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientVisitsPage() {
  await requirePortal("patient");
  const t = await getTranslations("visits");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button asChild>
          <Link href={PORTALS.patient.book}>
            <CalendarDays aria-hidden />
            {t("book")}
          </Link>
        </Button>
      </div>
      <VisitsScreen />
    </div>
  );
}
