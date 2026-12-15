import "server-only";

import { addDays, fromCairoLocal } from "~/lib/time";
import type { ClinicDay } from "~/schemas/clinic-calendar";
import { db } from "~/server/db";
import { listOwnerDoctors } from "~/server/services/booking-answers";
import type { ClinicContext } from "~/server/services/clinic-settings";
import type { Prisma } from "../../../generated/prisma/client";

/** More than anyone answers in one go. The next ones appear as these are answered. */
const REQUESTS_SHOWN = 50;

/**
 * What patients asked for and the clinic still has to answer, in all its branches, the first visit first.
 * Not what a doctor answers who owns the clinic. Like in the calendar, without the reason (AUTHZ-07).
 */
export async function listClinicRequests({ clinicDb }: ClinicContext) {
  const where = {
    status: "REQUESTED",
    startsAt: { gt: new Date() },
    deletedAt: null,
    doctorId: { notIn: await listOwnerDoctors({ clinicDb }) },
  } satisfies Prisma.AppointmentWhereInput;
  const [total, rows] = await Promise.all([
    clinicDb.appointment.count({ where }),
    clinicDb.appointment.findMany({
      where,
      take: REQUESTS_SHOWN,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        updatedAt: true,
        doctorId: true,
        startsAt: true,
        visitType: true,
        branchId: true,
        proposedStartsAt: true,
        branch: { select: { name: true } },
        doctor: { select: { user: { select: { name: true } } } },
        patient: { select: { fullName: true } },
        clinicPatient: { select: { fullName: true } },
      },
    }),
  ]);
  return {
    total,
    items: rows.map(
      ({ updatedAt, branch, doctor, patient, clinicPatient, ...request }) => ({
        ...request,
        version: updatedAt,
        branchName: branch?.name ?? null,
        doctorName: doctor.user.name,
        patientName: (clinicPatient ?? patient)!.fullName,
      }),
    ),
  };
}

/**
 * One day of a branch, with a column for each doctor who works there. Why someone comes is between them
 * and the doctor, so the clinic doesn't see it (AUTHZ-07).
 */
export async function getClinicDay(
  { clinicDb }: ClinicContext,
  { branchId, date }: ClinicDay,
) {
  const day = {
    gte: fromCairoLocal(date, "00:00"),
    lt: fromCairoLocal(addDays(date, 1), "00:00"),
  };
  const [members, rules, extraHours, visits, owners] = await Promise.all([
    clinicDb.clinicMember.findMany({
      where: { status: "ACTIVE", user: { doctor: { isNot: null } } },
      orderBy: { id: "asc" },
      select: {
        defaultBranchId: true,
        defaultRoom: { select: { name: true } },
        user: { select: { doctor: { select: { id: true } } } },
      },
    }),
    clinicDb.availabilityRule.findMany({
      where: { branchId, isActive: true },
      select: { doctorId: true },
    }),
    clinicDb.availabilityException.findMany({
      where: { branchId, type: "EXTRA_HOURS", startsAt: day },
      select: { doctorId: true },
    }),
    clinicDb.appointment.findMany({
      where: {
        branchId,
        status: { notIn: ["CANCELLED", "DECLINED"] },
        deletedAt: null,
        startsAt: day,
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        updatedAt: true,
        doctorId: true,
        status: true,
        startsAt: true,
        visitType: true,
        branchId: true,
        feePiasters: true,
        checkedInAt: true,
        proposedStartsAt: true,
        patient: { select: { fullName: true } },
        clinicPatient: { select: { fullName: true } },
      },
    }),
    listOwnerDoctors({ clinicDb }),
  ]);

  const hasHours = new Set(
    [...rules, ...extraHours].map(({ doctorId }) => doctorId),
  );
  const bookable = members.flatMap(({ user, defaultRoom, defaultBranchId }) => {
    const doctorId = user.doctor!.id;
    const isHere = defaultBranchId === branchId;
    return isHere || hasHours.has(doctorId)
      ? { doctorId, room: isHere ? (defaultRoom?.name ?? null) : null }
      : [];
  });
  // Also someone who left the clinic but still has visits here.
  const others = new Set(visits.map(({ doctorId }) => doctorId));
  for (const { doctorId } of bookable) others.delete(doctorId);
  const columns = [
    ...bookable.map((column) => ({ ...column, canBook: true })),
    ...[...others].map((doctorId) => ({
      doctorId,
      room: null,
      canBook: false,
    })),
  ];

  const doctors = await db.doctor.findMany({
    where: { id: { in: columns.map(({ doctorId }) => doctorId) } },
    select: {
      id: true,
      user: { select: { name: true } },
      specialties: {
        where: { isPrimary: true },
        select: { specialty: { select: { nameAr: true, nameEn: true } } },
      },
    },
  });
  return columns.map((column) => {
    const doctor = doctors.find(({ id }) => id === column.doctorId)!;
    return {
      ...column,
      name: doctor.user.name,
      specialty: doctor.specialties[0]?.specialty ?? null,
      visits: visits
        .filter(({ doctorId }) => doctorId === column.doctorId)
        .map(({ updatedAt, patient, clinicPatient, ...visit }) => ({
          ...visit,
          version: updatedAt,
          /** Whether a request waits for the clinic, and not for the doctor who owns it. */
          isForClinic:
            visit.status === "REQUESTED" && !owners.includes(visit.doctorId),
          // The name the clinic knows. One of them is always there (CHECK in SQL).
          patientName: (clinicPatient ?? patient)!.fullName,
        })),
    };
  });
}
