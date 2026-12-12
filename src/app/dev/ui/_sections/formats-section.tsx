import { getTranslations } from "next-intl/server";

import type { Locale } from "~/i18n/config";
import { LOCALE_NAMES, LOCALES, TEXT_DIRECTION } from "~/i18n/config";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatTime,
} from "~/lib/format";

import { Section } from "./section";

const VISIT = new Date("2026-11-18T16:30:00Z");

const SAMPLES = [
  { key: "number", format: (locale: Locale) => formatNumber(12_450, locale) },
  {
    key: "percent",
    format: (locale: Locale) =>
      formatNumber(0.62, locale, { style: "percent" }),
  },
  { key: "date", format: (locale: Locale) => formatDate(VISIT, locale) },
  { key: "time", format: (locale: Locale) => formatTime(VISIT, locale) },
  { key: "money", format: (locale: Locale) => formatMoney(18_840_000, locale) },
  {
    key: "moneyWithPiasters",
    format: (locale: Locale) => formatMoney(120_050, locale),
  },
  { key: "refund", format: (locale: Locale) => formatMoney(-65_000, locale) },
] as const;

/** The same values in both languages, side by side. */
export async function FormatsSection() {
  const [t, arabic, english] = await Promise.all([
    getTranslations("devUi.formats"),
    getTranslations({ locale: "ar", namespace: "devUi.formats" }),
    getTranslations({ locale: "en", namespace: "devUi.formats" }),
  ]);
  const visits = {
    ar: arabic("visits", { count: 3 }),
    en: english("visits", { count: 3 }),
  };
  const rows = [
    ...SAMPLES.map(({ key, format }) => ({
      key,
      values: { ar: format("ar"), en: format("en") },
    })),
    { key: "plural", values: visits } as const,
  ];

  return (
    <Section title={t("title")}>
      <div className="overflow-x-auto rounded-xl border bg-card px-6 py-2">
        <table className="w-full text-start text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-3 text-start font-semibold">
                {t("sample")}
              </th>
              {LOCALES.map((locale) => (
                <th
                  key={locale}
                  scope="col"
                  lang={locale}
                  className="py-3 text-start font-semibold"
                >
                  {LOCALE_NAMES[locale]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, values }) => (
              <tr key={key} className="border-t">
                <th scope="row" className="py-3 pe-4 text-start font-normal">
                  {t(key)}
                </th>
                {LOCALES.map((locale) => (
                  <td key={locale} className="py-3 pe-4 font-semibold">
                    <span lang={locale} dir={TEXT_DIRECTION[locale]}>
                      {values[locale]}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
