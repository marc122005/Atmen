import "server-only";

import type { Transaction } from "~/server/lib/audit";
import type {
  AppointmentStatus,
  CalendarEventStatus,
} from "../../../generated/prisma/enums";

/**
 * Keeps the calendar of a patient the same as their visits. Everything that confirms, moves or ends a visit
 * calls this in the same transaction, so the two can't differ. Reading it is in patient-calendar.ts.
 */

const STATUS_OF = {
  // Only for a visit that was confirmed before: it has a new time that needs an answer.
  REQUESTED: "TENTATIVE",
  CONFIRMED: "CONFIRMED",
  CHECKED_IN: "CONFIRMED",
  IN_PROGRESS: "CONFIRMED",
  COMPLETED: "CONFIRMED",
  NO_SHOW: "CONFIRMED",
  CANCELLED: "CANCELLED",
  DECLINED: "CANCELLED",
} as const satisfies Record<AppointmentStatus, CalendarEventStatus>;

const CONFIRMED = (Object.keys(STATUS_OF) as AppointmentStatus[]).filter(
  (status) => STATUS_OF[status] === "CONFIRMED",
);

/** After a change of one visit. It gets an event when it is first confirmed, and then keeps that one. */
export async function syncCalendarEvent(
  tx: Transaction,
  appointmentId: string,
) {
  const { patientId, startsAt, endsAt, ...visit } =
    await tx.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      select: { patientId: true, status: true, startsAt: true, endsAt: true },
    });
  // Someone only the clinic knows has no calendar here.
  if (!patientId) return;
  const status = STATUS_OF[visit.status];
  const event = { status, startsAt, endsAt };
  if (status !== "CONFIRMED") {
    await tx.calendarEvent.updateMany({
      where: { appointmentId },
      data: event,
    });
    return;
  }
  await tx.calendarEvent.upsert({
    where: { appointmentId },
    create: { appointmentId, ...event },
    update: event,
    select: { id: true },
  });
}

/** For visits that were all cancelled together. */
export const cancelCalendarEvents = (
  tx: Transaction,
  appointmentIds: string[],
) =>
  tx.calendarEvent.updateMany({
    where: { appointmentId: { in: appointmentIds } },
    data: { status: "CANCELLED" },
  });

/** For confirmed visits that just became a patient's own. */
export async function addCalendarEvents(
  tx: Transaction,
  appointmentIds: string[],
) {
  const visits = await tx.appointment.findMany({
    where: {
      id: { in: appointmentIds },
      status: { in: CONFIRMED },
      deletedAt: null,
    },
    select: { id: true, startsAt: true, endsAt: true },
  });
  await tx.calendarEvent.createMany({
    data: visits.map(({ id: appointmentId, ...times }) => ({
      appointmentId,
      status: "CONFIRMED" as const,
      ...times,
    })),
    skipDuplicates: true,
  });
}
