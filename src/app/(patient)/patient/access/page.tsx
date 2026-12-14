import { getTranslations } from "next-intl/server";

import { AccessLogCard } from "~/components/access/access-log-card";
import { ClinicLinkCards } from "~/components/access/clinic-link-cards";
import { ConsentCards } from "~/components/access/consent-cards";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientAccessPage() {
  await requirePortal("patient");
  const t = await getTranslations("access");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {t("eyebrow")}
        </p>
        <h1 className="text-4xl tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.08fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <ClinicLinkCards />
          <ConsentCards />
        </div>
        <AccessLogCard />
      </div>
    </div>
  );
}
