import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import type { Booking } from "~/schemas/booking";
import { db } from "~/server/db";
import { listSlots } from "~/server/services/availability";
import { book, listBookingPeople } from "~/server/services/booking";
import {
  setAutoConfirm,
  updateDoctorFees,
} from "~/server/services/doctor-profile";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import { addDependent } from "~/server/services/family";
import { setNotificationPreference } from "~/server/services/notification-preferences";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

const TAKEN = { code: "CONFLICT", message: "SLOT_TAKEN" };
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let clinic: Awaited<ReturnType<typeof createTestClinic>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;
let date: string;

beforeEach(async () => {
  ({ date } = toCairo(daysAfter(new Date(), 3)));
  doctor = await createTestDoctor("doctor");
  clinic = await createTestClinic("heart");
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
  await db.clinicMember.create({
    data: {
      clinicId: clinic.clinicId,
      userId: doctor.userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
  await setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes: 10,
    hours: EVERY_DAY.map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "19:00",
      branchId: clinic.branchId,
    })),
  });
  await updateDoctorFees(doctor.actor, {
    inClinic: 55_000,
    telehealth: null,
    acceptsVideo: false,
  });
});

const at = (time: string, changes: Partial<Booking> = {}): Booking => ({
  doctorId: doctor.doctorId,
  startsAt: fromCairoLocal(date, time),
  visitType: "IN_CLINIC",
  branchId: clinic.branchId,
  idempotencyKey: randomUUID(),
  ...changes,
});

describe("booking", () => {
  it("asks the clinic, with the fee of the doctor and the break after the visit (TIME-02)", async () => {
    const { id } = await book(patient.actor, at("17:00", { reason: "Cough" }));
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      status: "REQUESTED",
      source: "PATIENT_APP",
      patientId: patient.patientId,
      bookedById: patient.userId,
      clinicId: clinic.clinicId,
      branchId: clinic.branchId,
      startsAt: fromCairoLocal(date, "17:00"),
      endsAt: fromCairoLocal(date, "17:40"),
      feePiasters: 55_000,
      reason: "Cough",
    });
    const alerts = await db.notification.findMany();
    expect(alerts).toMatchObject([
      {
        userId: clinic.ownerId,
        type: "APPOINTMENT",
        data: { appointmentId: id },
      },
    ]);
    // Nothing about who or why (PRIV-04).
    expect(JSON.stringify(alerts)).not.toMatch(/patient"|Cough/);
    // The time is gone at once, also from what was remembered (PERF-02).
    const slots = await listSlots({
      doctorId: doctor.doctorId,
      from: date,
      days: 1,
    });
    expect(
      slots.map(({ startsAt }) => toCairo(new Date(startsAt)).time),
    ).toEqual(["17:40", "18:20"]);
  });

  it("is confirmed at once when the doctor wants that, in a clinic they own", async () => {
    await db.clinicMember.updateMany({
      where: { userId: doctor.userId },
      data: { memberRole: "OWNER" },
    });
    await setAutoConfirm(doctor.actor, true);
    await setNotificationPreference(doctor.userId, {
      type: "APPOINTMENT",
      enabled: false,
    });
    const { status } = await book(patient.actor, at("17:00"));
    expect(status).toBe("CONFIRMED");
    expect(await db.notification.count()).toBe(0);
  });

  it("lets only one of two people have the same time (TIME-01)", async () => {
    // Many rounds, because who arrives first differs each time.
    for (let round = 0; round < 15; round++) {
      const results = await Promise.allSettled([
        book(patient.actor, at("17:00")),
        book(other.actor, at("17:00")),
      ]);
      const refused = results.filter(({ status }) => status === "rejected");
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({ reason: TAKEN });
      expect(await db.appointment.count()).toBe(1);
      await db.appointment.deleteMany();
    }
  });

  it("makes one visit from a double click (API-07)", async () => {
    for (let round = 0; round < 10; round++) {
      const same = at("17:00");
      const results = await Promise.all([
        book(patient.actor, same),
        book(patient.actor, same),
      ]);
      const again = await book(patient.actor, same);
      expect(new Set([...results, again].map(({ id }) => id)).size).toBe(1);
      expect(await db.appointment.count()).toBe(1);
      await db.appointment.deleteMany();
    }
  });

  it("never gives someone else's visit for their key", async () => {
    const same = at("17:00");
    await book(patient.actor, same);
    await expect(book(other.actor, same)).rejects.toMatchObject(TAKEN);
    await expect(
      book(other.actor, { ...same, startsAt: fromCairoLocal(date, "18:20") }),
    ).rejects.toMatchObject(TAKEN);
  });

  it("only takes times the doctor offers", async () => {
    const tooLate = toCairo(daysAfter(new Date(), 70)).date;
    for (const wanted of [
      at("17:10"),
      at("12:00"),
      at("17:00", { visitType: "TELEHEALTH", branchId: null }),
      at("17:00", { startsAt: fromCairoLocal("2026-01-01", "17:00") }),
      at("17:00", { startsAt: fromCairoLocal(tooLate, "17:00") }),
    ])
      await expect(book(patient.actor, wanted)).rejects.toMatchObject(TAKEN);
  });
});

describe("booking for someone else", () => {
  it("works for a child, and not for a stranger", async () => {
    await addDependent(patient.actor, {
      name: "Child",
      dateOfBirth: "2020-01-01",
      sex: "MALE",
      relationship: "CHILD",
      bloodType: null,
    });
    const people = await listBookingPeople(patient.actor);
    expect(people.map(({ name }) => name)).toEqual(["patient", "Child"]);
    const { patientId } = people[1]!;
    const { id } = await book(patient.actor, at("17:00", { patientId }));
    const visit = await db.appointment.findUniqueOrThrow({ where: { id } });
    expect(visit).toMatchObject({ patientId, bookedById: patient.userId });

    expect(await listBookingPeople(other.actor)).toHaveLength(1);
    for (const stranger of [patientId, patient.patientId])
      await expect(
        book(other.actor, at("18:20", { patientId: stranger })),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(book(doctor.actor, at("18:20"))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
