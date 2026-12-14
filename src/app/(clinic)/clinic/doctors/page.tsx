import { getTranslations } from "next-intl/server";

import { TeamScreen } from "~/components/clinic-team/team-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicDoctorsPage() {
  const { active } = await requireClinicPortal();
  if (active) return <TeamScreen />;
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("doctors")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
