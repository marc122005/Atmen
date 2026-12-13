import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toCairo } from "~/lib/time";
import type { WorkingHours } from "~/schemas/doctor";
import { db } from "~/server/db";
import {
  findSlot,
  forgetSlots,
  getAvailableSlots,
} from "~/server/services/availability";
import { updateDoctorFees } from "~/server/services/doctor-profile";
import {
  addScheduleException,
  getDoctorSchedule,
  removeScheduleException,
  setWorkingHours,
} from "~/server/services/doctor-schedule";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let clinic: Awaited<ReturnType<typeof createTestClinic>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;

beforeEach(async () => {
  // Egypt 2027: clocks go forward on Fri 30 Apr and back on Thu 28 Oct.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-01T10:00:00Z") });
  doctor = await createTestDoctor("doctor");
  clinic = await createTestClinic("heart");
  patient = await createTestPatient("patient");
  await db.clinicMember.create({
    data: {
      clinicId: clinic.clinicId,
      userId: doctor.userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
});
afterEach(() => vi.useRealTimers());

const THURSDAY = 4;
const FRIDAY = 5;

const work = (
  days: (Partial<WorkingHours["hours"][number]> & { weekday: number })[],
  bufferMinutes = 0,
) =>
  setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes,
    hours: days.map((day) => ({
      startTime: "17:00",
      endTime: "19:00",
      branchId: clinic.branchId,
      ...day,
    })),
  });

const book = async (
  startsAt: string,
  endsAt: string,
  status: "REQUESTED" | "CANCELLED" = "REQUESTED",
) => {
  await db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId: patient.patientId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      bookedById: patient.userId,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      status,
    },
  });
  await forgetSlots(doctor.doctorId);
};

const getSlots = (from: string, to = from) =>
  getAvailableSlots(doctor.doctorId, from, to);
/** On the clock in Cairo. */
const getTimes = async (from: string, to = from) =>
  (await getSlots(from, to)).map(
    ({ startsAt }) => toCairo(new Date(startsAt)).time,
  );
const EVENING = ["17:00", "17:30", "18:00", "18:30"];

describe("days when the clock changes (TIME-10)", () => {
  it("keeps 5 PM at 5 PM before and after summer time starts", async () => {
    await work([{ weekday: THURSDAY }, { weekday: FRIDAY }]);
    expect(await getTimes("2027-04-29", "2027-04-30")).toEqual([
      ...EVENING,
      ...EVENING,
    ]);
    const slots = await getSlots("2027-04-29", "2027-04-30");
    // UTC+2 on Thursday and UTC+3 on Friday.
    expect(slots[0]!.startsAt).toBe("2027-04-29T15:00:00.000Z");
    expect(slots[4]!.startsAt).toBe("2027-04-30T14:00:00.000Z");
  });

  it("has no times in the hour that summer time skips", async () => {
    await work([{ weekday: FRIDAY, startTime: "00:00", endTime: "02:00" }]);
    expect(await getTimes("2027-04-30")).toEqual(["01:00", "01:30"]);
    expect(await getTimes("2027-05-07")).toEqual([
      "00:00",
      "00:30",
      "01:00",
      "01:30",
    ]);
  });

  it("offers the hour that comes twice in autumn once", async () => {
    await work([{ weekday: THURSDAY, startTime: "22:00", endTime: "00:00" }]);
    expect(await getTimes("2027-10-28")).toEqual([
      "22:00",
      "22:30",
      "23:00",
      "23:30",
    ]);
  });

  it("finds bookings on both days", async () => {
    await work([{ weekday: THURSDAY }, { weekday: FRIDAY }]);
    await book("2027-04-30T14:00:00Z", "2027-04-30T14:30:00Z");
    expect(await getTimes("2027-04-30")).toEqual(EVENING.slice(1));
  });
});

describe("a normal week", () => {
  it("only has times on the doctor's days", async () => {
    await work([{ weekday: THURSDAY }]);
    expect(await getTimes("2027-04-09", "2027-04-14")).toEqual([]);
    expect(await getSlots("2027-04-08")).toHaveLength(4);
    expect((await getSlots("2027-04-08"))[0]).toEqual({
      startsAt: "2027-04-08T15:00:00.000Z",
      endsAt: "2027-04-08T15:30:00.000Z",
      minutes: 30,
      visitType: "IN_CLINIC",
      clinicId: clinic.clinicId,
      branchId: clinic.branchId,
    });
  });

  it("leaves out what is already past", async () => {
    await work([{ weekday: THURSDAY }]);
    expect(await getTimes("2027-04-01")).toEqual(EVENING);
    vi.setSystemTime(new Date("2027-04-01T15:30:00Z"));
    expect(await getTimes("2027-04-01")).toEqual(EVENING.slice(2));
  });

  it("leaves out booked times, also the break after a visit (TIME-02)", async () => {
    await work([{ weekday: THURSDAY }], 10);
    expect(await getTimes("2027-04-08")).toEqual(["17:00", "17:40", "18:20"]);
    await book("2027-04-08T15:00:00Z", "2027-04-08T15:45:00Z");
    expect(await getTimes("2027-04-08")).toEqual(["18:20"]);
    // A cancelled visit gives its time back (TIME-03).
    await book("2027-04-08T16:20:00Z", "2027-04-08T17:00:00Z", "CANCELLED");
    expect(await getTimes("2027-04-08")).toEqual(["18:20"]);
  });
});

describe("days that are different", () => {
  it("has no times on a day off", async () => {
    await work([{ weekday: THURSDAY }, { weekday: FRIDAY }]);
    await addScheduleException(doctor.actor, {
      type: "TIME_OFF",
      from: "2027-04-08",
      to: "2027-04-08",
      reason: "",
    });
    expect(await getTimes("2027-04-08", "2027-04-09")).toEqual(EVENING);
    const { exceptions } = await getDoctorSchedule(doctor.actor);
    await removeScheduleException(doctor.actor, exceptions[0]!.id);
    expect(await getTimes("2027-04-08")).toEqual(EVENING);
  });

  it("adds extra hours without offering a time twice", async () => {
    await work([{ weekday: THURSDAY }]);
    await addScheduleException(doctor.actor, {
      type: "EXTRA_HOURS",
      date: "2027-04-08",
      startTime: "18:00",
      endTime: "20:00",
      branchId: clinic.branchId,
      reason: "",
    });
    expect(await getTimes("2027-04-08")).toEqual([
      ...EVENING,
      "19:00",
      "19:30",
    ]);
  });
});

describe("who can be booked", () => {
  it("needs a fee for video visits", async () => {
    await work([{ weekday: THURSDAY, branchId: null }]);
    expect(await getTimes("2027-04-08")).toEqual([]);
    await updateDoctorFees(doctor.actor, {
      inClinic: null,
      telehealth: 45_000,
      acceptsVideo: true,
    });
    expect(await getTimes("2027-04-08")).toEqual(EVENING);
  });

  it("needs an approved doctor, who still works in an approved clinic", async () => {
    await work([{ weekday: THURSDAY }]);
    const expectNothing = async () => {
      await forgetSlots(doctor.doctorId);
      expect(await getTimes("2027-04-08")).toEqual([]);
    };
    const setClinic = (verificationStatus: "PENDING" | "APPROVED") =>
      db.clinic.update({
        where: { id: clinic.clinicId },
        data: { verificationStatus },
      });
    await setClinic("PENDING");
    await expectNothing();
    await setClinic("APPROVED");
    await db.clinicMember.updateMany({
      where: { userId: doctor.userId },
      data: { status: "REMOVED" },
    });
    await expectNothing();
    await db.clinicMember.updateMany({
      where: { userId: doctor.userId },
      data: { status: "ACTIVE" },
    });
    await db.doctor.update({
      where: { id: doctor.doctorId },
      data: { verificationStatus: "PENDING" },
    });
    await expectNothing();
  });
});

it("finds one slot for a booking, without trusting the cache (PERF-03)", async () => {
  await work([{ weekday: THURSDAY }]);
  await getSlots("2027-04-08");
  const wanted = {
    startsAt: new Date("2027-04-08T15:00:00Z"),
    visitType: "IN_CLINIC",
    branchId: clinic.branchId,
  } as const;
  expect(await findSlot(doctor.doctorId, wanted)).not.toBeNull();
  const other = await createTestClinic("other");
  const nope = [
    { ...wanted, startsAt: new Date("2027-04-08T15:10:00Z") },
    { ...wanted, branchId: other.branchId },
    { ...wanted, visitType: "TELEHEALTH" as const, branchId: null },
    { ...wanted, startsAt: new Date("2027-03-25T15:00:00Z") },
  ];
  for (const slot of nope)
    expect(await findSlot(doctor.doctorId, slot)).toBeNull();
  await book("2027-04-08T15:00:00Z", "2027-04-08T15:30:00Z");
  expect(await findSlot(doctor.doctorId, wanted)).toBeNull();
});
