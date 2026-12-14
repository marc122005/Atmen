import type { Locale } from "~/i18n/config";

import { TIME_ZONE } from "./constants";

/**
 * ar: "nu-latn" keeps Western digits (12,450), like the approved screens and printed lab reports.
 * en: the UAE variant is the one that writes "18 Sep 2026" and "6:30 PM", as in the designs.
 */
const INTL_LOCALE = {
  ar: "ar-EG-u-nu-latn",
  en: "en-AE",
} as const satisfies Record<Locale, string>;

const PIASTERS_PER_POUND = 100;

const DATE_OPTIONS = {
  day: "numeric",
  month: "short",
  year: "numeric",
} as const satisfies Intl.DateTimeFormatOptions;

const TIME_OPTIONS = {
  hour: "numeric",
  minute: "2-digit",
} as const satisfies Intl.DateTimeFormatOptions;

export function formatNumber(
  value: number,
  locale: Locale,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(INTL_LOCALE[locale], options).format(value);
}

/** 120000 → "1,200 EGP" / "1,200 ج.م.". Piasters are shown only when there are any. */
export function formatMoney(piasters: number, locale: Locale) {
  if (!Number.isSafeInteger(piasters)) {
    throw new RangeError("Money must be a whole number of piasters (DATA-04)");
  }

  const fractionDigits = piasters % PIASTERS_PER_POUND === 0 ? 0 : 2;
  const amount = formatNumber(piasters / PIASTERS_PER_POUND, locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

  // Intl puts the English code first ("EGP 1,200"). The designs put it last in both languages.
  return `${amount}\u00a0${currencyName(locale)}`;
}

/** "EGP" or "ج.م." */
const currencyName = (locale: Locale) =>
  new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency: "EGP",
  })
    .formatToParts(0)
    .find(({ type }) => type === "currency")?.value ?? "EGP";

function formatInCairo(
  date: Date,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    ...options,
    timeZone: TIME_ZONE,
  }).format(date);
}

export const formatDate = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, DATE_OPTIONS);

/** "Tuesday, 8 December" */
export const formatDay = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** "Wed, 9 Dec" */
export const formatShortDay = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

/**
 * "12 – 18 December". Node puts thin spaces around the dash and Chrome puts normal ones, so without this the
 * page that the server sends does not match the browser.
 */
export const formatDayRange = (first: Date, last: Date, locale: Locale) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: "numeric",
    month: "long",
    timeZone: TIME_ZONE,
  })
    .formatRange(first, last)
    .replaceAll("\u2009", " ");

/** "Thu 6:30 PM" */
export const formatShortDayTime = (date: Date, locale: Locale) =>
  `${formatInCairo(date, locale, { weekday: "short" })} ${formatTime(date, locale)}`;

/** "Thu" and "17 Dec", for two lines. */
export const formatDayAndMonth = (date: Date, locale: Locale) => [
  formatInCairo(date, locale, { weekday: "short" }),
  formatInCairo(date, locale, { day: "numeric", month: "short" }),
];

/** "Monday", for 0 (Sunday) to 6 (Saturday). */
export const formatWeekday = (weekday: number, locale: Locale) =>
  // 4 January 2026 was a Sunday.
  new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2026, 0, 4 + weekday)));

/** "November 2026" */
export const formatMonth = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, { month: "long", year: "numeric" });

/** "Nov" */
export const formatShortMonth = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, { month: "short" });

export const formatTime = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, TIME_OPTIONS);

export const formatDateTime = (date: Date, locale: Locale) =>
  formatInCairo(date, locale, { ...DATE_OPTIONS, ...TIME_OPTIONS });

/** "+201002219044" → "+20 100 221 9044". Always read left to right. */
export const formatPhone = (phone: string) =>
  phone.replace(/^(\+20)(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3 $4");
