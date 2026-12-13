import { addDays, weekdayOf } from "./time";

export const SCHEDULE_VIEWS = ["day", "week", "month"] as const;
export type ScheduleView = (typeof SCHEDULE_VIEWS)[number];

const WEEK = 7;

/** The Saturday on or before a date. Weeks start on it in Egypt. */
const getWeekStart = (date: string) =>
  addDays(date, -((weekdayOf(date) + 1) % WEEK));
const getMonthStart = (date: string) => `${date.slice(0, 8)}01`;
const getNextMonth = (date: string) =>
  getMonthStart(addDays(getMonthStart(date), 31));

/** The days around `date` that a view shows. A month has full weeks, so also days of other months. */
export function getRange(view: ScheduleView, date: string) {
  if (view === "day") return { from: date, days: 1 };
  if (view === "week") return { from: getWeekStart(date), days: WEEK };
  const from = getWeekStart(getMonthStart(date));
  let days = 4 * WEEK;
  while (addDays(from, days) < getNextMonth(date)) days += WEEK;
  return { from, days };
}

/** A date in the period before (-1) or after (1). */
export function movePeriod(view: ScheduleView, date: string, step: -1 | 1) {
  if (view === "day") return addDays(date, step);
  if (view === "week") return addDays(date, step * WEEK);
  return step === 1
    ? getNextMonth(date)
    : getMonthStart(addDays(getMonthStart(date), -1));
}
