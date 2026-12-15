import {
  addHours,
  addMinutes,
  differenceInMilliseconds,
  differenceInMinutes,
  isValid,
} from "date-fns";
import { millisecondsInDay } from "date-fns/constants";
import { formatInTimeZone, getTimezoneOffset } from "date-fns-tz";

import { TIME_ZONE } from "./constants";

/**
 * The only file that does time math (TIME-08). It never reads the server's time zone (TIME-09).
 *
 * Dates are "2026-09-18" and times are "17:00", both on the clock in Cairo.
 */

const END_OF_DAY = "24:00";
/** How the database and forms write the end of a day. */
const MIDNIGHT = "00:00";

/** An end time of "00:00" is the end of the day, not its start. */
export const toEndTime = (time: string) =>
  time === MIDNIGHT ? END_OF_DAY : time;

/** What the calendar and clock in Cairo show at that moment. `weekday` is 0 for Sunday to 6 for Saturday. */
export function toCairo(instant: Date) {
  const [date = "", time = "", isoWeekday] = formatInTimeZone(
    instant,
    TIME_ZONE,
    "yyyy-MM-dd HH:mm i",
  ).split(" ");

  return { date, time, weekday: Number(isoWeekday) % 7 };
}

/**
 * The moment when the clock in Cairo shows this date and time.
 *
 * Egypt changes its clocks at midnight, which leaves two special hours a year:
 * - Spring: 00:00–00:59 does not exist, so the result is one hour later (00:30 → 01:30).
 * - Autumn: 23:00–23:59 happens twice, so the result is the first one.
 *
 * date-fns-tz `fromZonedTime` is not used because in spring it returns the evening before.
 */
export function fromCairoLocal(date: string, time: string) {
  const clock = `${date} ${time}`;
  const asUtc = new Date(`${date}T${time}:00Z`);
  // The second check rejects dates that JavaScript rolls over, such as 30 February.
  if (!isValid(asUtc) || asUtc.toISOString().slice(0, 16) !== `${date}T${time}`)
    throw new RangeError("Expected a real date (YYYY-MM-DD) and time (HH:mm)");

  // The offset is different on each side of a clock change, so try the earlier one first.
  const candidates = [-24, 24].map((hours) => {
    const offset = getTimezoneOffset(TIME_ZONE, addHours(asUtc, hours));
    return new Date(asUtc.getTime() - offset);
  });
  const exact = candidates.find((candidate) => {
    const cairo = toCairo(candidate);
    return `${cairo.date} ${cairo.time}` === clock;
  });

  return exact ?? candidates[0]!;
}

/** The first moment of the day in Cairo that contains `instant`. */
export const startOfCairoDay = (instant: Date) =>
  fromCairoLocal(toCairo(instant).date, "00:00");

/** Full days of 24 hours, for how long something lasts. Not for calendar dates. */
export const daysAfter = (instant: Date, days: number) =>
  addHours(instant, days * 24);

export const minutesAfter = (instant: Date, minutes: number) =>
  addMinutes(instant, minutes);
export const minutesBetween = (start: Date, end: Date) =>
  differenceInMinutes(end, start);

/** Calendar arithmetic in UTC, which has no clock changes. */
export const addDays = (date: string, days: number) =>
  addHours(new Date(`${date}T00:00:00Z`), days * 24)
    .toISOString()
    .slice(0, 10);
export const nextDate = (date: string) => addDays(date, 1);

/** Every date from `first` to `last`, with both. */
export function datesBetween(first: string, last: string) {
  const dates: string[] = [];
  for (let date = first; date <= last; date = nextDate(date)) dates.push(date);
  return dates;
}

/** 0 for Sunday to 6 for Saturday. */
export const weekdayOf = (date: string) =>
  new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * "17:00" as Prisma wants it for a column with only a time, and back. It has no day and no time zone, so
 * UTC only keeps the digits the same (TIME-07).
 */
export const toTimeColumn = (time: string) =>
  new Date(`1970-01-01T${time}:00Z`);
export const fromTimeColumn = (value: Date) =>
  value.toISOString().slice(11, 16);

/** In full years, on the calendar in Cairo. `birthDate` is a date without a time, so it is in UTC. */
export function getAge(birthDate: Date, now: Date) {
  const born = birthDate.toISOString().slice(0, 10);
  const { date } = toCairo(now);
  const years = Number(date.slice(0, 4)) - Number(born.slice(0, 4));
  const hadBirthday = date.slice(5) >= born.slice(5);
  return hadBirthday ? years : years - 1;
}

/** The moment when hours on `date` end. "24:00" and "00:00" are both midnight at the end of that day. */
export const endOfHours = (date: string, endTime: string) =>
  toEndTime(endTime) === END_OF_DAY
    ? fromCairoLocal(nextDate(date), MIDNIGHT)
    : fromCairoLocal(date, endTime);

type WorkingHours = {
  date: string;
  startTime: string;
  /** "24:00" means until the end of the day. */
  endTime: string;
  slotMinutes: number;
  /** Break after each visit. It is part of `endsAt`, so it can't be booked either (TIME-02). */
  bufferMinutes?: number;
};

/** Splits one day's working hours into bookable slots. The last visit ends by `endTime`. */
export function cairoSlots({
  date,
  startTime,
  endTime,
  slotMinutes,
  bufferMinutes = 0,
}: WorkingHours) {
  const isWholeMinutes =
    Number.isInteger(slotMinutes) && Number.isInteger(bufferMinutes);
  if (!isWholeMinutes || slotMinutes <= 0 || bufferMinutes < 0)
    throw new RangeError("Slot and buffer must be whole, positive minutes");
  // Both are "HH:mm", so text order is time order.
  if (startTime >= endTime)
    throw new RangeError("Working hours must end after they start");

  const closesAt = endOfHours(date, endTime);

  const slots: { startsAt: Date; endsAt: Date }[] = [];
  let startsAt = fromCairoLocal(date, startTime);
  while (addMinutes(startsAt, slotMinutes) <= closesAt) {
    const endsAt = addMinutes(startsAt, slotMinutes + bufferMinutes);
    if (!isRepeatedHour(startsAt)) slots.push({ startsAt, endsAt });
    startsAt = endsAt;
  }
  return slots;
}

/** The second 23:00–23:59 in autumn. A patient could not tell it from the first, so it is not bookable. */
function isRepeatedHour(instant: Date) {
  const { date, time } = toCairo(instant);
  return fromCairoLocal(date, time) < instant;
}

/** Whole days until then. The last hours still count as a day. */
export const getDaysLeft = (until: Date, now: Date) =>
  Math.max(
    0,
    Math.ceil(differenceInMilliseconds(until, now) / millisecondsInDay),
  );

/** The days of the week from Saturday, when it starts in Egypt. Sunday is 0. */
export const WEEK = [6, 0, 1, 2, 3, 4, 5];
