import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { listSlots } from "~/server/services/availability";
import { book, bookAtDesk } from "~/server/services/booking";
import { getClinicDay } from "~/server/services/clinic-calendar";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import {
  cancelClinicVisit,
  listDoctorVisits,
  moveClinicVisit,
} from "~/server/services/visits";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

const TAKEN = { code: "CONFLICT", message: "SLOT_TAKEN" };
const NOT_FOUND = { code: "NOT_FOUND" };

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
let date: string;

const contextOf = ({ clinicId, ownerId }: Clinic) => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER" as const,
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});

beforeEach(async () => {
  ({ date } = toCairo(daysAfter(new Date(), 3)));
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  doctor = await createTestDoctor("doctor");
  patient = await createTestPatient("patient");
  for (const { clinicId } of [a, b])
    await db.clinicMember.create({
      data: {
        clinicId,
        userId: doctor.userId,
        memberRole: "DOCTOR",
        status: "ACTIVE",
      },
    });
  await setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes: 0,
    hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "19:00",
      branchId: a.branchId,
    })),
  });
});

const at = (time: string) => fromCairoLocal(date, time);
const bookAt = (time: string, clinic = a, key: string = randomUUID()) =>
  bookAtDesk(contextOf(clinic), {
    clinicPatientId: clinic.clinicPatientId,
    doctorId: doctor.doctorId,
    branchId: clinic.branchId,
    startsAt: at(time),
    idempotencyKey: key,
  });
const seen = async (id: string) => ({
  appointmentId: id,
  version: (await db.appointment.findUniqueOrThrow({ where: { id } }))
    .updatedAt,
});
const getDay = (clinic = a) =>
  getClinicDay(contextOf(clinic), { branchId: clinic.branchId, date });
const getEvents = (userId: string) =>
  db.notification.count({ where: { userId } });

describe("booking at the desk", () => {
  it("is confirmed, and shows up for the doctor", async () => {
    const { id, status } = await bookAt("17:30");
    expect(status).toBe("CONFIRMED");
    expect(
      await listDoctorVisits(doctor.actor, { from: date, days: 1 }),
    ).toMatchObject([{ id, patientName: "a", status: "CONFIRMED" }]);
    expect(await getEvents(doctor.userId)).toBe(1);
    expect(await getDay()).toMatchObject([
      {
        doctorId: doctor.doctorId,
        canBook: true,
        visits: [{ id, patientName: "a" }],
      },
    ]);
  });

  it("takes a time once, also against a patient who books it", async () => {
    await bookAt("17:00");
    await expect(bookAt("17:00")).rejects.toMatchObject(TAKEN);
    const results = await Promise.allSettled([
      bookAt("18:00"),
      book(patient.actor, {
        doctorId: doctor.doctorId,
        startsAt: at("18:00"),
        visitType: "IN_CLINIC",
        branchId: a.branchId,
        idempotencyKey: randomUUID(),
      }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
  });

  it("gives the same visit when it is sent twice", async () => {
    const key = randomUUID();
    const first = await bookAt("17:00", a, key);
    expect((await bookAt("17:00", a, key)).id).toBe(first.id);
  });

  it("only works with people, branches and hours of that clinic", async () => {
    const booking = {
      clinicPatientId: a.clinicPatientId,
      doctorId: doctor.doctorId,
      branchId: a.branchId,
      startsAt: at("17:00"),
      idempotencyKey: randomUUID(),
    };
    await expect(
      bookAtDesk(contextOf(a), {
        ...booking,
        clinicPatientId: b.clinicPatientId,
      }),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      bookAtDesk(contextOf(b), {
        ...booking,
        clinicPatientId: b.clinicPatientId,
      }),
    ).rejects.toMatchObject(NOT_FOUND);
    // The doctor has no hours in the other clinic.
    await expect(bookAt("17:00", b)).rejects.toMatchObject(TAKEN);
  });

  it("tells a patient who linked their account, and is theirs too", async () => {
    await db.clinicPatient.update({
      where: { id: a.clinicPatientId },
      data: { patientId: patient.patientId, linkStatus: "ACTIVE" },
    });
    const { id } = await bookAt("17:00");
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      patientId: patient.patientId,
      clinicPatientId: a.clinicPatientId,
      source: "CLINIC_DESK",
    });
    expect(await getEvents(patient.userId)).toBe(1);
    await moveClinicVisit(contextOf(a), {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    await cancelClinicVisit(contextOf(a), await seen(id));
    expect(await getEvents(patient.userId)).toBe(3);
    expect(await getEvents(doctor.userId)).toBe(3);
  });

  it("doesn't share the link before the patient agreed", async () => {
    await db.clinicPatient.update({
      where: { id: a.clinicPatientId },
      data: { patientId: patient.patientId, linkStatus: "PENDING" },
    });
    const { id } = await bookAt("17:00");
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ patientId: null });
    expect(await getEvents(patient.userId)).toBe(0);
  });
});

describe("changing a visit from the clinic", () => {
  it("moves and cancels, and the old time is free again", async () => {
    const { id } = await bookAt("17:00");
    await bookAt("17:30");
    const version = await seen(id);
    await expect(
      moveClinicVisit(contextOf(a), { ...version, startsAt: at("17:30") }),
    ).rejects.toMatchObject(TAKEN);
    await moveClinicVisit(contextOf(a), { ...version, startsAt: at("18:30") });
    await expect(
      cancelClinicVisit(contextOf(a), version),
    ).rejects.toMatchObject({ message: "VISIT_CHANGED" });
    await cancelClinicVisit(contextOf(a), await seen(id));
    const free = await listSlots({
      doctorId: doctor.doctorId,
      from: date,
      days: 1,
    });
    expect(
      free.map(({ startsAt }) => toCairo(new Date(startsAt)).time),
    ).toEqual(["17:00", "18:00", "18:30"]);
    // The secretary who booked it doesn't need a message about it.
    expect(await getEvents(a.ownerId)).toBe(0);
  });

  it("is only for the clinic of the visit", async () => {
    const { id } = await bookAt("17:00");
    await expect(
      cancelClinicVisit(contextOf(b), await seen(id)),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await getDay(b)).toEqual([]);
    expect(
      await getClinicDay(contextOf(b), { branchId: a.branchId, date }),
    ).toEqual([]);
  });
});
