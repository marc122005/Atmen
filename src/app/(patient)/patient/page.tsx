import { CalendarDays, Upload } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { PatientHome } from "~/components/patient-home/patient-home";
import { Button } from "~/components/ui/button";
import { formatDay } from "~/lib/format";
import { getFirstName } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { toCairo } from "~/lib/time";
import { requirePortal } from "~/server/lib/portal-access";

/** "12:00" and "17:00" compare as text, because every time has five characters. */
const getGreeting = (time: string) =>
  time < "12:00" ? "morning" : time < "17:00" ? "afternoon" : "evening";

export default async function PatientHomePage() {
  const { user } = await requirePortal("patient");
  const t = await getTranslations("patientHome");
  const now = new Date();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t(`greeting.${getGreeting(toCairo(now).time)}`)}
          </p>
          <h1 className="text-4xl tracking-tight break-words">
            {t("title", { name: getFirstName(user.name) })}
          </h1>
          <p className="text-muted-foreground">
            {t("subtitle", { date: formatDay(now, await getLocale()) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="outline">
            <Link href={PORTALS.patient.labAnalyzer}>
              <Upload aria-hidden />
              {t("upload")}
            </Link>
          </Button>
          <Button asChild>
            <Link href={PORTALS.patient.book}>
              <CalendarDays aria-hidden />
              {t("book")}
            </Link>
          </Button>
        </div>
      </div>
      <PatientHome />
    </div>
  );
}
