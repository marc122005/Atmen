import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { OwnInvitations } from "~/components/clinic-team/own-invitations";
import { TodayScreen } from "~/components/schedule/today-screen";
import { Button } from "~/components/ui/button";
import { formatDay } from "~/lib/format";
import { getGreeting } from "~/lib/greeting";
import { getFirstName } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorHomePage() {
  const { user } = await requirePortal("doctor");
  const [t, tHome, tRecords, locale] = await Promise.all([
    getTranslations("today"),
    getTranslations("patientHome"),
    getTranslations("records"),
    getLocale(),
  ]);
  const now = new Date();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {formatDay(now, locale)}
          </p>
          <h1 className="text-4xl tracking-tight break-words">
            {t("title", {
              greeting: tHome(`greeting.${getGreeting(now)}`),
              name: tRecords("doctor", { name: getFirstName(user.name) }),
            })}
          </h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={PORTALS.doctor.schedule}>
            <CalendarDays aria-hidden />
            {t("openSchedule")}
          </Link>
        </Button>
      </div>
      <OwnInvitations />
      <TodayScreen />
    </div>
  );
}
