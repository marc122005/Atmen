import { expect, it } from "vitest";

import { createCalendarFile } from "./calendar";

it("writes a visit in UTC, with special signs made safe", () => {
  const file = createCalendarFile({
    id: "one",
    title: "Visit, Dr. A; B",
    startsAt: new Date("2026-12-17T16:30:00Z"),
    minutes: 30,
    place: "1 Street\nCairo",
    now: new Date("2026-12-13T10:00:00Z"),
  });
  expect(file.split("\r\n")).toEqual([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Atmen//Visits//EN",
    "BEGIN:VEVENT",
    "UID:one@atmen",
    "DTSTAMP:20261213T100000Z",
    "DTSTART:20261217T163000Z",
    "DTEND:20261217T170000Z",
    "SUMMARY:Visit\\, Dr. A\\; B",
    "LOCATION:1 Street\\nCairo",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]);
});
