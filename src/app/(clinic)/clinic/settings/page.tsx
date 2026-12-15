import { getLocale, getTranslations } from "next-intl/server";

import { BookingsCard } from "~/components/clinic-settings/bookings-card";
import { BranchesCard } from "~/components/clinic-settings/branches-card";
import { DetailsCard } from "~/components/clinic-settings/details-card";
import { LaterCards } from "~/components/clinic-settings/later-cards";
import { OpeningHoursCard } from "~/components/clinic-settings/opening-hours-card";
import { RoomsCard } from "~/components/clinic-settings/rooms-card";
import { ServicesCard } from "~/components/clinic-settings/services-card";
import { SecurityCard } from "~/components/settings/security-card";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";
import { can, ROLE_IN_CLINIC } from "~/server/lib/permissions";
import { listAreas } from "~/server/services/directory";

export default async function ClinicSettingsPage() {
  const { active } = await requireClinicPortal();
  const [t, tPages, locale, areas] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
    getLocale(),
    listAreas(),
  ]);
  const getName = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;
  const canManage =
    active && can(ROLE_IN_CLINIC[active.memberRole], "clinic:manage");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        {active && (
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("settings")}
          </p>
        )}
        <h1 className="text-4xl tracking-tight break-words">
          {active ? getName(active) : tPages("settings")}
        </h1>
      </div>
      {canManage ? (
        <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
          <div className="flex min-w-0 flex-col gap-5">
            <DetailsCard />
            <BranchesCard
              areas={areas.map((area) => ({
                id: area.id,
                name: getName(area),
                governorate: area.governorate,
              }))}
            />
            <ServicesCard />
            {active.branchId && <OpeningHoursCard branchId={active.branchId} />}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <BookingsCard />
            {active.branchId && <RoomsCard branchId={active.branchId} />}
            <SecurityCard />
            <LaterCards />
          </div>
        </div>
      ) : (
        <>
          <Card className="px-5.5">
            <p>{t(active ? "ownerOnly" : "noClinic")}</p>
          </Card>
          <SecurityCard />
        </>
      )}
    </div>
  );
}
