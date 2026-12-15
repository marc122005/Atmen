import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  cairoSlots,
  datesBetween,
  endOfHours,
  fromCairoLocal,
  getAge,
  getDaysLeft,
  minutesBetween,
  startOfCairoDay,
  toCairo,
  weekdayOf,
} from "./time";

const iso = (date: Date) => date.toISOString();
const slotTimes = (slots: { startsAt: Date }[]) =>
  slots.map(({ startsAt }) => toCairo(startsAt).time);

// Egypt 2026: clocks jump 00:00 → 01:00 on Fri 24 Apr, and go back 24:00 → 23:00 on Thu 29 Oct.
// Everything runs in three server time zones, because the result must not depend on it (TIME-09).
describe.each([
  ["UTC", 0],
  ["Africa/Cairo", -120],
  ["America/New_York", 300],
])("server in %s", (timeZone, januaryOffset) => {
  const original = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = timeZone;
  });
  afterAll(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  it("really runs in that time zone", () => {
    expect(new Date("2026-01-15T12:00:00Z").getTimezoneOffset()).toBe(
      januaryOffset,
    );
  });

  describe("toCairo", () => {
    it("is UTC+2 in winter and UTC+3 in summer", () => {
      expect(toCairo(new Date("2026-01-15T10:00:00Z")).time).toBe("12:00");
      expect(toCairo(new Date("2026-07-15T10:00:00Z")).time).toBe("13:00");
    });

    it("gives the Cairo date and weekday, with Sunday as 0", () => {
      expect(toCairo(new Date("2026-01-17T22:30:00Z"))).toEqual({
        date: "2026-01-18",
        time: "00:30",
        weekday: 0,
      });
      expect(toCairo(new Date("2026-01-17T21:30:00Z")).weekday).toBe(6);
    });
  });

  it("lists dates with both ends, and knows their weekdays", () => {
    expect(datesBetween("2026-04-23", "2026-04-25")).toEqual([
      "2026-04-23",
      "2026-04-24",
      "2026-04-25",
    ]);
    expect(datesBetween("2026-04-25", "2026-04-23")).toEqual([]);
    expect(weekdayOf("2026-04-24")).toBe(5);
  });

  it("ends hours at midnight when the day is over", () => {
    expect(iso(endOfHours("2026-01-15", "00:00"))).toBe(
      "2026-01-15T22:00:00.000Z",
    );
    expect(iso(endOfHours("2026-01-15", "21:00"))).toBe(
      "2026-01-15T19:00:00.000Z",
    );
  });

  describe("fromCairoLocal", () => {
    it("uses the offset of that day", () => {
      expect(iso(fromCairoLocal("2026-01-15", "17:00"))).toBe(
        "2026-01-15T15:00:00.000Z",
      );
      expect(iso(fromCairoLocal("2026-07-15", "17:00"))).toBe(
        "2026-07-15T14:00:00.000Z",
      );
    });

    it("keeps 5 PM at 5 PM on both sides of a clock change (TIME-07)", () => {
      const days = ["2026-04-23", "2026-04-24", "2026-10-29", "2026-10-30"];
      const times = days.map(
        (day) => toCairo(fromCairoLocal(day, "17:00")).time,
      );
      expect(times).toEqual(["17:00", "17:00", "17:00", "17:00"]);
    });

    it("moves a time skipped in spring forward, never to the day before", () => {
      expect(toCairo(fromCairoLocal("2026-04-24", "00:30"))).toEqual({
        date: "2026-04-24",
        time: "01:30",
        weekday: 5,
      });
    });

    it("picks the first 11:30 PM when autumn has two", () => {
      expect(iso(fromCairoLocal("2026-10-29", "23:30"))).toBe(
        "2026-10-29T20:30:00.000Z",
      );
    });

    it.each([
      ["2026-02-30", "10:00"],
      ["2026-13-01", "10:00"],
      ["18/09/2026", "10:00"],
      ["2026-09-18", "25:00"],
      ["2026-09-18", "5 PM"],
    ])("rejects %s %s", (date, time) => {
      expect(() => fromCairoLocal(date, time)).toThrow(RangeError);
    });
  });

  describe("startOfCairoDay", () => {
    it("is midnight in Cairo, not in UTC", () => {
      expect(iso(startOfCairoDay(new Date("2026-01-15T22:30:00Z")))).toBe(
        "2026-01-15T22:00:00.000Z",
      );
    });

    it("is 1 AM on the spring day that has no midnight", () => {
      expect(iso(startOfCairoDay(new Date("2026-04-24T10:00:00Z")))).toBe(
        "2026-04-23T22:00:00.000Z",
      );
    });

    it("is right on the autumn day of 25 hours", () => {
      const lastMinute = new Date("2026-10-29T21:59:00Z");
      expect(iso(startOfCairoDay(lastMinute))).toBe("2026-10-28T21:00:00.000Z");
    });
  });

  describe("cairoSlots", () => {
    it("cuts working hours into slots and drops one that does not fit", () => {
      const slots = cairoSlots({
        date: "2026-01-19",
        startTime: "17:00",
        endTime: "18:45",
        slotMinutes: 30,
      });
      expect(slotTimes(slots)).toEqual(["17:00", "17:30", "18:00"]);
      expect(iso(slots[0]!.startsAt)).toBe("2026-01-19T15:00:00.000Z");
      expect(iso(slots[0]!.endsAt)).toBe("2026-01-19T15:30:00.000Z");
    });

    it("includes the buffer in endsAt, so it is protected too (TIME-02)", () => {
      const slots = cairoSlots({
        date: "2026-01-19",
        startTime: "17:00",
        endTime: "18:10",
        slotMinutes: 30,
        bufferMinutes: 10,
      });
      expect(slotTimes(slots)).toEqual(["17:00", "17:40"]);
      expect(iso(slots[0]!.endsAt)).toBe(iso(slots[1]!.startsAt));
    });

    it("skips the hour that does not exist in spring", () => {
      const slots = cairoSlots({
        date: "2026-04-24",
        startTime: "00:00",
        endTime: "02:00",
        slotMinutes: 30,
      });
      expect(slotTimes(slots)).toEqual(["01:00", "01:30"]);
    });

    it("never offers the same clock time twice in autumn", () => {
      const slots = cairoSlots({
        date: "2026-10-29",
        startTime: "22:00",
        endTime: "24:00",
        slotMinutes: 45,
      });
      expect(slotTimes(slots)).toEqual(["22:00", "22:45", "23:30"]);
    });

    it.each([
      { startTime: "18:00", endTime: "17:00", slotMinutes: 30 },
      { startTime: "17:00", endTime: "18:00", slotMinutes: 0 },
      { startTime: "17:00", endTime: "18:00", slotMinutes: 12.5 },
      {
        startTime: "17:00",
        endTime: "18:00",
        slotMinutes: 30,
        bufferMinutes: -5,
      },
    ])("rejects impossible working hours %o", (hours) => {
      expect(() => cairoSlots({ date: "2026-01-19", ...hours })).toThrow(
        RangeError,
      );
    });
  });
});

describe("minutesBetween", () => {
  it("counts real minutes, also when the clocks change", () => {
    // Egypt's summer time began on 24 April 2026 at midnight.
    const before = fromCairoLocal("2026-04-23", "23:30");
    const after = fromCairoLocal("2026-04-24", "01:30");
    expect(minutesBetween(before, after)).toBe(60);
    expect(minutesBetween(before, before)).toBe(0);
  });
});

describe("getAge", () => {
  it("counts a birthday from midnight in Cairo", () => {
    const born = new Date("1992-03-14");
    // 23:59 the day before, then 00:00.
    expect(getAge(born, new Date("2026-03-13T21:59:00Z"))).toBe(33);
    expect(getAge(born, new Date("2026-03-13T22:00:00Z"))).toBe(34);
    expect(getAge(born, new Date("2026-12-13T10:00:00Z"))).toBe(34);
  });
});

it("counts the last hours as a day (getDaysLeft)", () => {
  const now = new Date("2026-12-13T20:00:00Z");
  expect(getDaysLeft(new Date("2026-12-13T21:00:00Z"), now)).toBe(1);
  expect(getDaysLeft(new Date("2026-12-20T20:00:00Z"), now)).toBe(7);
  expect(getDaysLeft(new Date("2026-12-12T20:00:00Z"), now)).toBe(0);
});
