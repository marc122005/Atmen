import "server-only";

import { TRPCError } from "@trpc/server";

import {
  fromCairoLocal,
  fromTimeColumn,
  nextDate,
  toCairo,
  toTimeColumn,
} from "~/lib/time";
import {
  getEnd,
  type ScheduleException,
  type WorkingHours,
} from "~/schemas/doctor";
import { db } from "~/server/db";
import type { Actor, Transaction } from "~/server/lib/audit";
import { forgetDirectory } from "~/server/services/doctor-directory";
import {
  getOwnDoctorId,
  listWorkplaces,
} from "~/server/services/doctor-profile";

/** Visits that hold the doctor's time (TIME-01). */
export const ACTIVE_VISITS = [
  "REQUESTED",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
] as const;

/** The doctor's week, and the days that are different from now on. */
export async function getDoctorSchedule(actor: Actor) {
  const doctorId = await getOwnDoctorId(actor);
  const [rules, exceptions] = await Promise.all([
    db.availabilityRule.findMany({
      where: { doctorId, isActive: true },
      orderBy: [{ weekday: "asc" }, { startTime: "asc" }, { id: "asc" }],
      select: {
        id: true,
        weekday: true,
        startTime: true,
        endTime: true,
        slotMinutes: true,
        bufferMinutes: true,
        branchId: true,
        visitType: true,
      },
    }),
    db.availabilityException.findMany({
      where: { doctorId, endsAt: { gt: new Date() } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        type: true,
        startsAt: true,
        endsAt: true,
        visitType: true,
        branchId: true,
        reason: true,
      },
    }),
  ]);
  return {
    slotMinutes: rules[0]?.slotMinutes ?? null,
    bufferMinutes: rules[0]?.bufferMinutes ?? null,
    hours: rules.map(
      ({ weekday, startTime, endTime, visitType, branchId }) => ({
        weekday,
        startTime: fromTimeColumn(startTime),
        endTime: fromTimeColumn(endTime),
        branchId: visitType === "TELEHEALTH" ? null : branchId,
      }),
    ),
    exceptions,
  };
}

/** Where a visit happens. Only in a clinic the doctor works in, or anywhere for a video visit. */
async function findPlaces(userId: string, tx: Transaction) {
  const workplaces = await listWorkplaces(userId, tx);
  const clinicOf = new Map(
    workplaces.flatMap(({ clinic }) =>
      clinic.branches.map(({ id }) => [id, clinic.id] as const),
    ),
  );
  return (branchId: string | null) => {
    if (!branchId) return { visitType: "TELEHEALTH" } as const;
    const clinicId = clinicOf.get(branchId);
    if (!clinicId)
      throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
    return { visitType: "IN_CLINIC", clinicId, branchId } as const;
  };
}

/** Replaces the doctor's week. Visits that are already booked stay as they are. */
export async function setWorkingHours(
  actor: Actor,
  { slotMinutes, bufferMinutes, hours }: WorkingHours,
) {
  const doctorId = await getOwnDoctorId(actor);
  const validFrom = new Date(toCairo(new Date()).date);
  await db.$transaction(async (tx) => {
    // One save at a time, or two at once would both add their hours.
    await tx.$queryRaw`SELECT id FROM doctors WHERE id = ${doctorId}::uuid FOR UPDATE`;
    const getPlace = await findPlaces(actor.actorUserId!, tx);
    await tx.availabilityRule.deleteMany({ where: { doctorId } });
    await tx.availabilityRule.createMany({
      data: hours.map(({ weekday, startTime, endTime, branchId }) => ({
        doctorId,
        ...getPlace(branchId),
        weekday,
        startTime: toTimeColumn(startTime),
        endTime: toTimeColumn(endTime),
        slotMinutes,
        bufferMinutes,
        validFrom,
      })),
    });
  });
  // It also says where the doctor works.
  await forgetDirectory();
}

/** Adds days off or extra hours. Returns how many booked visits are in the days off: those stay booked. */
export async function addScheduleException(
  actor: Actor,
  exception: ScheduleException,
) {
  const doctorId = await getOwnDoctorId(actor);
  const { type, reason } = exception;
  const [startsAt, endsAt, place] =
    exception.type === "TIME_OFF"
      ? [
          fromCairoLocal(exception.from, "00:00"),
          fromCairoLocal(nextDate(exception.to), "00:00"),
          {},
        ]
      : [
          fromCairoLocal(exception.date, exception.startTime),
          fromCairoLocal(...getEnd(exception.date, exception.endTime)),
          (await findPlaces(actor.actorUserId!, db))(exception.branchId),
        ];
  await db.availabilityException.create({
    data: {
      doctorId,
      type,
      startsAt,
      endsAt,
      reason: reason || null,
      ...place,
    },
    select: { id: true },
  });
  const bookedCount =
    type === "TIME_OFF"
      ? await db.appointment.count({
          where: {
            doctorId,
            status: { in: [...ACTIVE_VISITS] },
            deletedAt: null,
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
        })
      : 0;
  return { bookedCount };
}

export async function removeScheduleException(
  actor: Actor,
  exceptionId: string,
) {
  const doctorId = await getOwnDoctorId(actor);
  const { count } = await db.availabilityException.deleteMany({
    where: { id: exceptionId, doctorId },
  });
  if (!count) throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
}
