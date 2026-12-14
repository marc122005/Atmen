import { getTranslations } from "next-intl/server";

import { CalendarScreen } from "~/components/clinic-calendar/calendar-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicCalendarPage() {
  const { active } = await requireClinicPortal();
  if (active?.branchId)
    return <CalendarScreen key={active.branchId} branchId={active.branchId} />;
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("calendar")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
