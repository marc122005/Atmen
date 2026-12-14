import { getLocale, getTranslations } from "next-intl/server";

import { OverviewScreen } from "~/components/clinic-overview/overview-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicHomePage() {
  const { active } = await requireClinicPortal();
  if (active?.branchId)
    return (
      <OverviewScreen
        key={active.branchId}
        clinicName={
          (await getLocale()) === "ar" ? active.nameAr : active.nameEn
        }
        branchId={active.branchId}
      />
    );
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("home")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
