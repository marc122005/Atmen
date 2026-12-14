import { getTranslations } from "next-intl/server";

import { ClinicPatientsScreen } from "~/components/clinic-patients/clinic-patients-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicPatientsPage() {
  const { active } = await requireClinicPortal();
  if (active) return <ClinicPatientsScreen />;
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("patients")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
