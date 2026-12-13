import { describe, expect, it } from "vitest";

import { getRange, movePeriod } from "./schedule-range";

describe("the days a doctor sees", () => {
  it("is one day, or a week from Saturday", () => {
    expect(getRange("day", "2026-12-15")).toEqual({
      from: "2026-12-15",
      days: 1,
    });
    for (const date of ["2026-12-12", "2026-12-15", "2026-12-18"])
      expect(getRange("week", date)).toEqual({ from: "2026-12-12", days: 7 });
  });

  it("is a month with full weeks", () => {
    // 1 December 2026 is a Tuesday, and the 31st a Thursday.
    expect(getRange("month", "2026-12-15")).toEqual({
      from: "2026-11-28",
      days: 35,
    });
    // Starts on a Saturday and has 28 days.
    expect(getRange("month", "2031-02-10")).toEqual({
      from: "2031-02-01",
      days: 28,
    });
    // The longest one: 31 days from a Friday.
    expect(getRange("month", "2027-01-01")).toEqual({
      from: "2026-12-26",
      days: 42,
    });
  });

  it("goes back and forth, over the end of a year too", () => {
    expect(movePeriod("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(movePeriod("week", "2027-01-02", -1)).toBe("2026-12-26");
    expect(movePeriod("month", "2026-12-31", 1)).toBe("2027-01-01");
    expect(movePeriod("month", "2027-01-31", -1)).toBe("2026-12-01");
    expect(movePeriod("month", "2027-01-31", 1)).toBe("2027-02-01");
  });
});
