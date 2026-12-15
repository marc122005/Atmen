import { getTranslations } from "next-intl/server";

import { ClinicRequestsScreen } from "~/components/clinic-calendar/requests-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicRequestsPage() {
  const { active } = await requireClinicPortal();
  if (active) return <ClinicRequestsScreen key={active.clinicId} />;
  const [t, tRequests] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("clinicRequests"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tRequests("title")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
