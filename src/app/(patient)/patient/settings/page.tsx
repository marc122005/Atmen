import { getTranslations } from "next-intl/server";

import { LanguageCard } from "~/components/settings/language-card";
import { NotificationsCard } from "~/components/settings/notifications-card";
import { PersonalDetailsCard } from "~/components/settings/personal-details-card";
import { PrivacyCard } from "~/components/settings/privacy-card";
import { SecurityCard } from "~/components/settings/security-card";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientSettingsPage() {
  await requirePortal("patient");
  const t = await getTranslations("settings");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {t("eyebrow")}
        </p>
        <h1 className="text-4xl tracking-tight">{t("title")}</h1>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <PersonalDetailsCard />
          <LanguageCard />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SecurityCard />
          <NotificationsCard />
          <PrivacyCard />
        </div>
      </div>
    </div>
  );
}
