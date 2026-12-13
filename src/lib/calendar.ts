import { minutesAfter } from "./time";

/** Commas, semicolons and line breaks mean something in a calendar file (RFC 5545). */
const escapeText = (text: string) =>
  text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** 20261217T163000Z */
const toStamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** One visit, for the calendar on someone's phone or computer. */
export const createCalendarFile = ({
  id,
  title,
  startsAt,
  minutes,
  place,
  now,
}: {
  id: string;
  title: string;
  startsAt: Date;
  minutes: number;
  place: string;
  now: Date;
}) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Atmen//Visits//EN",
    "BEGIN:VEVENT",
    `UID:${id}@atmen`,
    `DTSTAMP:${toStamp(now)}`,
    `DTSTART:${toStamp(startsAt)}`,
    `DTEND:${toStamp(minutesAfter(startsAt, minutes))}`,
    `SUMMARY:${escapeText(title)}`,
    `LOCATION:${escapeText(place)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
