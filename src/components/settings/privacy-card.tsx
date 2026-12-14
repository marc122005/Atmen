import { useTranslations } from "next-intl";

import { CloseAccountRow } from "~/components/settings/close-account";
import { ExportDataRow } from "~/components/settings/export-data";
import {
  ComingSoonRow,
  SettingsCard,
} from "~/components/settings/settings-card";

export function PrivacyCard() {
  const t = useTranslations("settings.privacy");
  return (
    <SettingsCard title={t("title")}>
      <div className="flex flex-col gap-3 divide-y *:not-last:pb-3">
        <ComingSoonRow title={t("ai.title")} detail={t("ai.detail")} />
        <ComingSoonRow title={t("usage.title")} detail={t("usage.detail")} />
        <ExportDataRow />
        <CloseAccountRow />
      </div>
    </SettingsCard>
  );
}
