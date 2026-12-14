import "server-only";

import { BOOKING_DAYS_AHEAD } from "~/lib/constants";
import {
  addDays,
  cairoSlots,
  datesBetween,
  endOfHours,
  fromCairoLocal,
  fromTimeColumn,
  minutesAfter,
  toCairo,
  toEndTime,
  weekdayOf,
} from "~/lib/time";
import type { DoctorSlots } from "~/schemas/directory";
import { db } from "~/server/db";
import { cached, forget } from "~/server/lib/cache";
import type { VisitType } from "../../../generated/prisma/enums";

const CACHE_SECONDS = 5 * 60;
/** For extra hours of a doctor without weekly hours. */
const DEFAULT_LENGTH = { slotMinutes: 30, bufferMinutes: 0 };

/** Visits that hold the doctor's time, as in the exclusion constraint (TIME-01). */
export const ACTIVE_VISITS = [
  "REQUESTED",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
] as const;

/** Moments are ISO text, because this is also kept in Redis. */
export type Slot = {
  startsAt: string;
  /** With the break after the visit (TIME-02). */
  endsAt: string;
  /** How long the visit itself is. */
  minutes: number;
  visitType: VisitType;
  clinicId: string | null;
  branchId: string | null;
};

const topicOf = (doctorId: string) => `slots:${doctorId}`;

/** After a booking, a cancellation, or a change of the doctor's hours (PERF-02). */
export const forgetSlots = (doctorId: string) => forget(topicOf(doctorId));

/**
 * The times patients can book, from `fromDate` to `toDate` on the calendar in Cairo, with both. Empty when
 * the doctor can't be booked at all. It can be a little behind: a booking still has to ask the database
 * (PERF-03).
 */
export async function getAvailableSlots(
  doctorId: string,
  fromDate: string,
  toDate: string,
): Promise<Slot[]> {
  const days = datesBetween(fromDate, toDate);
  // One look at the database for all the days that aren't remembered.
  let schedule: ReturnType<typeof loadSchedule> | undefined;
  const slots = await Promise.all(
    days.map((date) =>
      cached(
        { topic: topicOf(doctorId), input: date, seconds: CACHE_SECONDS },
        async () =>
          getSlotsOfDay(
            await (schedule ??= loadSchedule(doctorId, fromDate, toDate)),
            date,
          ),
      ),
    ),
  );
  // Not remembered, as time goes on.
  const now = new Date().toISOString();
  return slots.flat().filter(({ startsAt }) => startsAt > now);
}

/** A few days of the time in which patients can book. */
export function listSlots({ doctorId, from, days }: DoctorSlots) {
  const { first, last } = getBookingDates();
  const start = from > first ? from : first;
  const end = addDays(from, days - 1);
  return getAvailableSlots(doctorId, start, end < last ? end : last);
}

/** From today until as far ahead as patients can book. */
function getBookingDates() {
  const { date: first } = toCairo(new Date());
  return { first, last: addDays(first, BOOKING_DAYS_AHEAD) };
}

/** The same for one moment, straight from the database. For a booking. */
export async function findSlot(
  doctorId: string,
  wanted: { startsAt: Date; visitType: VisitType; branchId: string | null },
): Promise<Slot | null> {
  if (wanted.startsAt <= new Date()) return null;
  const { date } = toCairo(wanted.startsAt);
  if (date > getBookingDates().last) return null;
  const startsAt = wanted.startsAt.toISOString();
  const schedule = await loadSchedule(doctorId, date, date);
  return (
    getSlotsOfDay(schedule, date).find(
      (slot) =>
        slot.startsAt === startsAt &&
        slot.visitType === wanted.visitType &&
        slot.branchId === wanted.branchId,
    ) ?? null
  );
}

/** How many visits fit in a doctor's day in one clinic, with the ones that are booked already. */
export async function countDaySlots(
  doctorId: string,
  clinicId: string,
  date: string,
) {
  const schedule = await loadSchedule(doctorId, date, date);
  return getSlotsOfDay({ ...schedule, visits: [] }, date).filter(
    (slot) => slot.clinicId === clinicId,
  ).length;
}

/** From the first to the last visit that fits in a doctor's day in one branch. Null on a day off. */
export async function getDayHours(
  doctorId: string,
  branchId: string,
  date: string,
) {
  const schedule = await loadSchedule(doctorId, date, date);
  const slots = getSlotsOfDay({ ...schedule, visits: [] }, date).filter(
    (slot) => slot.branchId === branchId,
  );
  const [first, last] = [slots[0], slots.at(-1)];
  return first && last
    ? { startsAt: new Date(first.startsAt), endsAt: new Date(last.endsAt) }
    : null;
}

async function loadSchedule(doctorId: string, first: string, last: string) {
  const doctor = await db.doctor.findFirst({
    where: {
      id: doctorId,
      verificationStatus: "APPROVED",
      user: { status: "APPROVED" },
    },
    select: {
      feeTelehealthPiasters: true,
      user: {
        select: {
          clinicMemberships: {
            where: {
              status: "ACTIVE",
              clinic: { verificationStatus: "APPROVED" },
            },
            select: { clinicId: true },
          },
        },
      },
    },
  });
  if (!doctor) return { rules: [], exceptions: [], visits: [] };

  const clinics = new Set(
    doctor.user.clinicMemberships.map(({ clinicId }) => clinicId),
  );
  /** A clinic has to be approved, and the doctor still has to work there. Video visits need a fee. */
  const isOpen = (place: {
    visitType: VisitType | null;
    clinicId: string | null;
  }) =>
    place.visitType === "TELEHEALTH"
      ? doctor.feeTelehealthPiasters !== null
      : place.clinicId !== null && clinics.has(place.clinicId);

  const overlapsDays = {
    startsAt: { lt: endOfHours(last, "24:00") },
    endsAt: { gt: fromCairoLocal(first, "00:00") },
  };
  const [rules, exceptions, visits] = await Promise.all([
    db.availabilityRule.findMany({
      where: { doctorId, isActive: true },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
    }),
    db.availabilityException.findMany({
      where: { doctorId, ...overlapsDays },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    }),
    db.appointment.findMany({
      where: {
        doctorId,
        status: { in: [...ACTIVE_VISITS] },
        deletedAt: null,
        ...overlapsDays,
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);
  return {
    rules: rules.filter(isOpen),
    exceptions: exceptions.filter(
      (exception) => exception.type === "TIME_OFF" || isOpen(exception),
    ),
    visits,
  };
}

type Schedule = Awaited<ReturnType<typeof loadSchedule>>;
type Period = { startsAt: Date; endsAt: Date };

const isOverlap = (a: Period, b: Period) =>
  a.startsAt < b.endsAt && b.startsAt < a.endsAt;

function getSlotsOfDay({ rules, exceptions, visits }: Schedule, date: string) {
  const weekday = weekdayOf(date);
  const day = new Date(`${date}T00:00:00Z`);
  const daysOff = exceptions.filter(({ type }) => type === "TIME_OFF");
  const weekly = rules
    .filter(
      (rule) =>
        rule.weekday === weekday &&
        rule.validFrom <= day &&
        (!rule.validTo || rule.validTo >= day),
    )
    .map((rule) => ({
      ...rule,
      startTime: fromTimeColumn(rule.startTime),
      endTime: toEndTime(fromTimeColumn(rule.endTime)),
    }));
  const extra = exceptions
    .filter(
      ({ type, startsAt }) =>
        type === "EXTRA_HOURS" && toCairo(startsAt).date === date,
    )
    .map(({ startsAt, endsAt, visitType, clinicId, branchId }) => ({
      visitType: visitType!,
      clinicId,
      branchId,
      startTime: toCairo(startsAt).time,
      endTime: toEndTime(toCairo(endsAt).time),
      slotMinutes: rules[0]?.slotMinutes ?? DEFAULT_LENGTH.slotMinutes,
      bufferMinutes: rules[0]?.bufferMinutes ?? DEFAULT_LENGTH.bufferMinutes,
    }));

  const open: (Period & Omit<Slot, "startsAt" | "endsAt">)[] = [];
  const isExtraTaken = (visitType: VisitType, slot: Period) =>
    open.some(
      (other) => other.visitType === visitType && isOverlap(other, slot),
    );
  for (const [index, hours] of [...weekly, ...extra].entries()) {
    const { visitType, clinicId, branchId } = hours;
    const isExtra = index >= weekly.length;
    for (const slot of cairoSlots({ ...hours, date })) {
      const visit = {
        startsAt: slot.startsAt,
        endsAt: minutesAfter(slot.startsAt, hours.slotMinutes),
      };
      const isFree =
        // The break after a visit may be in a day off.
        !daysOff.some((period) => isOverlap(period, visit)) &&
        !visits.some((period) => isOverlap(period, slot)) &&
        // Extra hours can be on top of the weekly ones. Those times are there only once.
        !(isExtra && isExtraTaken(visitType, slot));
      if (isFree)
        open.push({
          ...slot,
          minutes: hours.slotMinutes,
          visitType,
          clinicId,
          branchId,
        });
    }
  }
  return open
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(({ startsAt, endsAt, ...place }) => ({
      ...place,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    }));
}
