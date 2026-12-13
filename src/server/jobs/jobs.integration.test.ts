import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter, minutesAfter } from "~/lib/time";
import { db } from "~/server/db";
import { listNotifications } from "~/server/services/notifications";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { AppointmentStatus } from "../../../generated/prisma/enums";

import { type JobName, JOBS } from "./jobs";

setupTestDatabase();

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let now: Date;
beforeEach(async () => {
  patient = await createTestPatient("Salma");
  doctor = await createTestDoctor("Tarek");
  await db.user.updateMany({ data: { locale: "en" } });
  now = new Date();
});

const titles = async (userId: string) =>
  (await listNotifications(userId, { limit: 20 })).items.map(
    ({ title }) => title,
  );
/** At the same moment, and then once more. */
const runThreeTimes = async (job: JobName) => {
  await Promise.allSettled([JOBS[job](), JOBS[job]()]);
  await JOBS[job]();
};

const addVisit = (
  startsAt: Date,
  status: AppointmentStatus = "CONFIRMED",
  patientId = patient.patientId,
) =>
  db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId,
      bookedById: patient.userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status,
      startsAt,
      endsAt: minutesAfter(startsAt, 30),
    },
  });
const addConsent = async (days: number, endsIn: number) => {
  const expiresAt = daysAfter(now, endsIn);
  return db.consent.create({
    data: {
      patientId: patient.patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      scopes: ["LABS"],
      status: "ACTIVE",
      startsAt: daysAfter(expiresAt, -days),
      expiresAt,
    },
  });
};
const getConsent = (id: string) =>
  db.consent.findUniqueOrThrow({ where: { id } });

describe("appointment reminders", () => {
  it("are sent once for each visit in the next 24 hours", async () => {
    const soon = await addVisit(minutesAfter(now, 23 * 60));
    await addVisit(minutesAfter(now, 25 * 60));
    await addVisit(minutesAfter(now, 60), "REQUESTED");
    await addVisit(minutesAfter(now, 120), "CANCELLED");
    await addVisit(minutesAfter(now, -60));

    await runThreeTimes("appointment-reminders");
    expect(await titles(patient.userId)).toEqual(["Your visit is coming up"]);
    // Someone who has the visit open can still answer it.
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id: soon.id } }),
    ).toMatchObject({
      reminderSentAt: expect.any(Date) as Date,
      updatedAt: soon.updatedAt,
    });
  });

  it("go to whoever booked for a child without an account", async () => {
    const child = await db.patient.create({
      data: {
        createdById: patient.userId,
        mrn: "MRN-child",
        fullName: "Child",
        dateOfBirth: new Date("2020-01-01"),
        sex: "MALE",
      },
    });
    await addVisit(minutesAfter(now, 60), "CONFIRMED", child.id);
    await JOBS["appointment-reminders"]();
    expect(await titles(patient.userId)).toHaveLength(1);
  });
});

describe("expired consents", () => {
  it("change their status, and the doctor is told once", async () => {
    const { id } = await addConsent(7, -0.01);
    await runThreeTimes("expire-consents");
    expect((await getConsent(id)).status).toBe("EXPIRED");
    expect(await titles(doctor.userId)).toEqual([
      "Your access to a file ended",
    ]);
  });

  it("are the only ones that change", async () => {
    const { id } = await addConsent(7, 0.1);
    await JOBS["expire-consents"]();
    expect((await getConsent(id)).status).toBe("ACTIVE");
    expect(await titles(doctor.userId)).toEqual([]);
  });
});

describe("consents that end soon", () => {
  it.each([
    ["in 2 days", 7, 2, 1],
    ["in 4 days", 7, 4, 0],
    ["but were only for 2 days", 2, 1, 0],
    ["and are already over", 7, -1, 0],
  ])("%s", async (_, days, endsIn, notices) => {
    await addConsent(days, endsIn);
    await runThreeTimes("consents-ending-soon");
    expect(await titles(doctor.userId)).toEqual(
      Array(notices).fill("Access to a file ends soon"),
    );
  });
});

it("finishes the others when one fails, and then fails itself", async () => {
  const broken = await addVisit(minutesAfter(now, 60));
  await addVisit(minutesAfter(now, 120));
  await db.$executeRawUnsafe(`
    CREATE FUNCTION fail_reminder() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'broken'; END $$`);
  await db.$executeRawUnsafe(`
    CREATE TRIGGER fail_reminder BEFORE UPDATE ON appointments FOR EACH ROW
    WHEN (OLD.id = '${broken.id}') EXECUTE FUNCTION fail_reminder()`);
  try {
    await expect(JOBS["appointment-reminders"]()).rejects.toThrow(
      AggregateError,
    );
  } finally {
    await db.$executeRawUnsafe(`DROP FUNCTION fail_reminder CASCADE`);
  }
  expect(await titles(patient.userId)).toHaveLength(1);
  await JOBS["appointment-reminders"]();
  expect(await titles(patient.userId)).toHaveLength(2);
});
