import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { CalendarScreen } from "~/components/patient-calendar/calendar-screen";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientCalendarPage() {
  await requirePortal("patient");
  const t = await getTranslations("patientCalendar");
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
        <Button asChild variant="outline">
          <Link href={ROUTES.visits}>{t("visits")}</Link>
        </Button>
      </div>
      <CalendarScreen />
    </div>
  );
}
