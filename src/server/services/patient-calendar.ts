import "server-only";

import { TRPCError } from "@trpc/server";

import { addDays, fromCairoLocal } from "~/lib/time";
import type { ScheduleInput } from "~/schemas/visit";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { visitsOf } from "~/server/services/visits";

/** Far more than anyone has in the weeks that one page shows (API-06). */
const MAX_EVENTS = 200;

/**
 * The visits in the calendar of a patient, also those of relatives whose file they manage. `from` is a date
 * in Cairo. The names are read from the visit, so they are never old.
 */
export async function listCalendarEvents(
  { actorUserId }: Actor,
  { from, days }: ScheduleInput,
) {
  if (!actorUserId)
    throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
  const events = await db.calendarEvent.findMany({
    where: {
      startsAt: {
        gte: fromCairoLocal(from, "00:00"),
        lt: fromCairoLocal(addDays(from, days), "00:00"),
      },
      appointment: { ...visitsOf(actorUserId), deletedAt: null },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_EVENTS,
    select: {
      appointmentId: true,
      status: true,
      startsAt: true,
      endsAt: true,
      appointment: {
        select: {
          visitType: true,
          feePiasters: true,
          reason: true,
          doctor: {
            select: {
              user: { select: { name: true } },
              specialties: {
                where: { isPrimary: true },
                select: {
                  specialty: { select: { nameAr: true, nameEn: true } },
                },
              },
            },
          },
          clinic: { select: { nameAr: true, nameEn: true } },
          branch: {
            select: {
              name: true,
              addressLine: true,
              area: { select: { nameAr: true, nameEn: true } },
            },
          },
          patient: { select: { userId: true, fullName: true } },
        },
      },
    },
  });
  return events.map(
    ({ appointment: { doctor, patient, ...visit }, ...event }) => ({
      ...event,
      ...visit,
      doctorName: doctor.user.name,
      specialty: doctor.specialties[0]?.specialty ?? null,
      /** Null for their own visit. */
      patientName:
        patient?.userId === actorUserId ? null : (patient?.fullName ?? null),
    }),
  );
}
