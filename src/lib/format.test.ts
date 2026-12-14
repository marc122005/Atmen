import { describe, expect, it } from "vitest";

import {
  formatDate,
  formatDateTime,
  formatDay,
  formatDayRange,
  formatMoney,
  formatNumber,
  formatPhone,
  formatTime,
  formatWeekday,
} from "./format";

// Intl adds invisible direction marks and no-break spaces. They are kept in the UI and ignored here.
const visible = (text: string) =>
  text.replace(/[‎‏؜]/g, "").replace(/[  ]/g, " ");

const summerEvening = new Date("2026-09-18T15:30:00Z");

describe("formatNumber", () => {
  it("uses Western digits in both languages", () => {
    expect(formatNumber(12450, "en")).toBe("12,450");
    expect(formatNumber(12450, "ar")).toBe("12,450");
  });

  it("passes Intl options through", () => {
    expect(formatNumber(0.62, "en", { style: "percent" })).toBe("62%");
  });
});

describe("formatMoney", () => {
  it("turns piasters into pounds and hides empty piasters", () => {
    expect(visible(formatMoney(120_000, "en"))).toBe("1,200 EGP");
    expect(visible(formatMoney(120_000, "ar"))).toBe("1,200 ج.م.");
    expect(visible(formatMoney(0, "en"))).toBe("0 EGP");
  });

  it("shows two decimals when there are piasters", () => {
    expect(visible(formatMoney(120_050, "en"))).toBe("1,200.50 EGP");
    expect(visible(formatMoney(5, "ar"))).toBe("0.05 ج.م.");
  });

  it("keeps the sign of negative amounts", () => {
    expect(visible(formatMoney(-65_000, "en"))).toBe("-650 EGP");
    expect(visible(formatMoney(-65_000, "ar"))).toBe("-650 ج.م.");
  });

  it("rejects amounts that are not whole piasters (DATA-04)", () => {
    expect(() => formatMoney(12.5, "en")).toThrow(RangeError);
    expect(() => formatMoney(Number.NaN, "en")).toThrow(RangeError);
  });
});

describe("dates", () => {
  it("formats the date and time in both languages", () => {
    expect(visible(formatDate(summerEvening, "en"))).toBe("18 Sep 2026");
    expect(visible(formatDate(summerEvening, "ar"))).toBe("18 سبتمبر 2026");
    expect(visible(formatTime(summerEvening, "en"))).toBe("6:30 PM");
    expect(visible(formatTime(summerEvening, "ar"))).toBe("6:30 م");
    expect(visible(formatDateTime(summerEvening, "en"))).toBe(
      "18 Sep 2026, 6:30 PM",
    );
  });

  it("writes the day with its weekday", () => {
    expect(visible(formatDay(summerEvening, "en"))).toBe(
      "Friday, 18 September",
    );
    expect(visible(formatDay(summerEvening, "ar"))).toBe("الجمعة، 18 سبتمبر");
  });

  it("names the days of the week from Sunday", () => {
    expect(formatWeekday(0, "en")).toBe("Sunday");
    expect(formatWeekday(6, "ar")).toBe("السبت");
  });

  it("uses Cairo winter time (UTC+2) and summer time (UTC+3)", () => {
    expect(visible(formatTime(new Date("2026-01-15T10:00:00Z"), "en"))).toBe(
      "12:00 PM",
    );
    expect(visible(formatTime(new Date("2026-07-15T10:00:00Z"), "en"))).toBe(
      "1:00 PM",
    );
  });

  it("moves to the next day at midnight in Cairo, not in UTC", () => {
    expect(visible(formatDate(new Date("2026-12-31T22:30:00Z"), "en"))).toBe(
      "1 Jan 2027",
    );
  });
});

describe("formatPhone", () => {
  it("splits an Egyptian number so it is easy to read", () => {
    expect(formatPhone("+201002219044")).toBe("+20 100 221 9044");
  });
});

it("writes a range of days with the same spaces on the server and in browsers", () => {
  const range = formatDayRange(
    new Date("2026-12-12T10:00:00Z"),
    new Date("2026-12-18T10:00:00Z"),
    "en",
  );
  expect(range).toBe("12 – 18 December");
});
