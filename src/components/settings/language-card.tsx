import { useLocale, useTranslations } from "next-intl";

import { SettingsCard } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { setLocale } from "~/i18n/actions";
import { LOCALE_NAMES, LOCALES, TEXT_DIRECTION } from "~/i18n/config";

export function LanguageCard() {
  const t = useTranslations("settings.language");
  const current = useLocale();
  return (
    <SettingsCard title={t("title")}>
      <div className="flex flex-wrap gap-2">
        {LOCALES.map((locale) => (
          <form key={locale} action={setLocale.bind(null, locale)}>
            <Button
              type="submit"
              variant={locale === current ? "outline" : "secondary"}
              aria-pressed={locale === current}
              lang={locale}
              dir={TEXT_DIRECTION[locale]}
              className={
                locale === current ? "border-primary bg-accent" : undefined
              }
            >
              {LOCALE_NAMES[locale]}
            </Button>
          </form>
        ))}
      </div>
    </SettingsCard>
  );
}
