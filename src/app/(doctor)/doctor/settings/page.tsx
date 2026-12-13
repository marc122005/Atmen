import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { AboutCard } from "~/components/doctor-profile/about-card";
import { BookingsCard } from "~/components/doctor-profile/bookings-card";
import { ExceptionsCard } from "~/components/doctor-profile/exceptions-card";
import { FeesCard } from "~/components/doctor-profile/fees-card";
import { HoursCard } from "~/components/doctor-profile/hours-card";
import { WorkplacesCard } from "~/components/doctor-profile/workplaces-card";
import { NotificationsCard } from "~/components/settings/notifications-card";
import { SecurityCard } from "~/components/settings/security-card";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";
import { requirePortal } from "~/server/lib/portal-access";
import { listAreas, listSpecialties } from "~/server/services/directory";
import { getOwnDoctorId } from "~/server/services/doctor-profile";

export default async function DoctorSettingsPage() {
  const { user } = await requirePortal("doctor");
  const [t, locale, specialties, areas, doctorId] = await Promise.all([
    getTranslations("doctorProfile"),
    getLocale(),
    listSpecialties(),
    listAreas(),
    getOwnDoctorId({ actorUserId: user.id }),
  ]);
  const name = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`${ROUTES.doctors}/${doctorId}`}>{t("preview")}</Link>
        </Button>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <AboutCard
            specialties={specialties.map((item) => ({
              id: item.id,
              name: name(item),
            }))}
          />
          <WorkplacesCard
            areas={areas.map((item) => ({
              id: item.id,
              name: name(item),
              governorate: item.governorate,
            }))}
          />
          <HoursCard />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <FeesCard />
          <BookingsCard />
          <ExceptionsCard />
          <NotificationsCard isDoctor />
          <SecurityCard needsTwoStep />
        </div>
      </div>
    </div>
  );
}
