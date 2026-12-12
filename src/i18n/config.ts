export const LOCALES = ["ar", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ar";

/** The language lives in a cookie, never in the URL (decision 11). */
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const TEXT_DIRECTION = {
  ar: "rtl",
  en: "ltr",
} as const satisfies Record<Locale, "rtl" | "ltr">;

/** Each language is always written in its own script, so people can find theirs. */
export const LOCALE_NAMES = {
  ar: "عربي",
  en: "English",
} as const satisfies Record<Locale, string>;
