import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { BrandLogo } from "~/components/brand/brand-logo";
import type { Locale } from "~/i18n/config";
import { LOCALES, TEXT_DIRECTION } from "~/i18n/config";

import { emphasis } from "./rich-text";
import { Section } from "./section";

const SWATCHES = [
  { key: "emerald", className: "bg-emerald" },
  { key: "emeraldHover", className: "bg-primary-hover" },
  { key: "sage", className: "bg-sage" },
  { key: "mint", className: "bg-mint" },
  { key: "cream", className: "bg-cream" },
  { key: "sand", className: "bg-sand" },
  { key: "terracotta", className: "bg-terracotta" },
  { key: "terracottaText", className: "bg-destructive" },
  { key: "terracottaSoft", className: "bg-destructive-soft" },
  { key: "amberSoft", className: "bg-warning" },
  { key: "amberText", className: "bg-warning-foreground" },
  { key: "aiCard", className: "bg-ai" },
  { key: "ink", className: "bg-ink" },
  { key: "mutedInk", className: "bg-muted-foreground" },
  { key: "border", className: "bg-border" },
  { key: "adminSurface", className: "bg-admin-surface" },
] as const;

export function FoundationsSection() {
  const t = useTranslations("devUi");

  return (
    <>
      <Section title={t("logo.title")}>
        <div className="flex flex-wrap gap-4">
          <div className="rounded-xl border bg-card p-6">
            <BrandLogo />
          </div>
          <div className="rounded-xl bg-admin p-6">
            <BrandLogo tone="inverse" />
          </div>
        </div>
      </Section>

      <Section title={t("colors.title")}>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
          {SWATCHES.map(({ key, className }) => (
            <li key={key} className="flex flex-col gap-2 text-xs">
              <span className={`h-16 rounded-md border ${className}`} />
              {t(`colors.${key}`)}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("typography.title")}>
        <div className="grid gap-4 md:grid-cols-2">
          {LOCALES.map((locale) => (
            <TypeSample key={locale} locale={locale} />
          ))}
        </div>
      </Section>
    </>
  );
}

/** Always shows its own language, so both fonts can be compared side by side. */
async function TypeSample({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "devUi.typography" });

  return (
    <div
      lang={locale}
      dir={TEXT_DIRECTION[locale]}
      className="flex flex-col gap-3 rounded-xl border bg-card p-6"
    >
      <h3 className="text-3xl">{t.rich("heading", emphasis)}</h3>
      <p>{t("body")}</p>
      <p className="text-sm text-muted-foreground">{t("note")}</p>
    </div>
  );
}
