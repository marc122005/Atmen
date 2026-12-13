import { useTranslations } from "next-intl";

import {
  ComingSoonRow,
  SettingsCard,
} from "~/components/settings/settings-card";

/** Parts of the design whose features don't exist yet: messages to patients, and the assistant. */
export function LaterCards() {
  const t = useTranslations("clinicSettings.later");
  const row = (key: "whatsapp" | "sms" | "ask" | "finance" | "summary") => (
    <ComingSoonRow title={t(`${key}.title`)} detail={t(`${key}.detail`)} />
  );
  return (
    <>
      <SettingsCard title={t("reminders")}>
        {row("whatsapp")}
        {row("sms")}
      </SettingsCard>
      <SettingsCard title={t("assistant")}>
        {row("ask")}
        {row("finance")}
        {row("summary")}
      </SettingsCard>
    </>
  );
}
