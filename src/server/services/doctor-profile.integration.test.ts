import { beforeEach, describe, expect, it } from "vitest";

import type { WorkingHours } from "~/schemas/doctor";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  getDoctorProfile,
  registerOwnClinic,
  updateDoctorFees,
  updateDoctorProfile,
} from "~/server/services/doctor-profile";
import {
  addScheduleException,
  getDoctorSchedule,
  removeScheduleException,
  setWorkingHours,
} from "~/server/services/doctor-schedule";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { uploadLicense } from "~/server/test/files";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };

let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let clinic: Awaited<ReturnType<typeof createTestClinic>>;

beforeEach(async () => {
  clearAttempts();
  doctor = await createTestDoctor("doctor");
  clinic = await createTestClinic("heart");
  await db.clinicMember.create({
    data: {
      clinicId: clinic.clinicId,
      userId: doctor.userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
});

const createSpecialty = (slug: string) =>
  db.specialty.create({ data: { slug, nameAr: slug, nameEn: slug } });

describe("a doctor's profile", () => {
  it("saves what patients see", async () => {
    const heart = await createSpecialty("heart");
    const eyes = await createSpecialty("eyes");
    const profile = {
      title: "Consultant",
      yearsExperience: 18,
      bioAr: "",
      bioEn: "Heart care",
      specialtyId: heart.id,
      otherSpecialtyId: eyes.id,
    };
    await updateDoctorProfile(doctor.actor, profile);
    await updateDoctorFees(doctor.actor, {
      inClinic: 55_000,
      telehealth: 45_000,
      acceptsVideo: true,
    });
    expect(await getDoctorProfile(doctor.actor)).toMatchObject({
      name: "doctor",
      title: "Consultant",
      yearsExperience: 18,
      bioAr: null,
      bioEn: "Heart care",
      specialtyIds: [heart.id, eyes.id],
      feeInClinicPiasters: 55_000,
      feeTelehealthPiasters: 45_000,
      workplaces: [{ id: clinic.clinicId, isOwner: false }],
    });

    await updateDoctorProfile(doctor.actor, {
      ...profile,
      specialtyId: eyes.id,
      otherSpecialtyId: null,
    });
    // Video visits stop when the doctor turns them off, whatever was typed.
    await updateDoctorFees(doctor.actor, {
      inClinic: 55_000,
      telehealth: 45_000,
      acceptsVideo: false,
    });
    expect(await getDoctorProfile(doctor.actor)).toMatchObject({
      specialtyIds: [eyes.id],
      feeTelehealthPiasters: null,
    });
  });

  it("only takes specialties that exist", async () => {
    await expect(
      updateDoctorProfile(doctor.actor, {
        title: "",
        yearsExperience: null,
        bioAr: "",
        bioEn: "",
        specialtyId: clinic.clinicId,
        otherSpecialtyId: null,
      }),
    ).rejects.toMatchObject({ message: "INVALID_SPECIALTY" });
  });

  it("is only for doctors", async () => {
    const patient = await createTestPatient("patient");
    await expect(getDoctorProfile(patient.actor)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });
});

describe("a doctor's own clinic", () => {
  it("is theirs, and waits for its license to be checked", async () => {
    const area = await db.area.findFirstOrThrow();
    const details = {
      clinicNameAr: "عيادتي",
      clinicNameEn: "My clinic",
      licenseNumber: "C-1",
      areaId: area.id,
      addressLine: "1 Street",
      licenseFile: await uploadLicense(),
    };
    await registerOwnClinic(doctor.actor, details);
    const { workplaces } = await getDoctorProfile(doctor.actor);
    expect(workplaces.at(-1)).toMatchObject({
      nameEn: "My clinic",
      isOwner: true,
      verificationStatus: "PENDING",
      branches: [{ addressLine: "1 Street" }],
    });
    // They are still a doctor (docs/decisions.md #2).
    const { role } = await db.user.findUniqueOrThrow({
      where: { id: doctor.userId },
    });
    expect(role).toBe("DOCTOR");

    await expect(
      registerOwnClinic(doctor.actor, details),
    ).rejects.toMatchObject({ message: "LICENSE_TAKEN" });
    await expect(
      registerOwnClinic(doctor.actor, {
        ...details,
        licenseNumber: "C-2",
        licenseFile: await uploadLicense(),
      }),
    ).rejects.toMatchObject({ message: "ALREADY_OWNER" });
  });
});

const week = (changes: Partial<WorkingHours["hours"][number]> = {}) => ({
  slotMinutes: 30,
  bufferMinutes: 5,
  hours: [
    {
      weekday: 1,
      startTime: "17:00",
      endTime: "21:00",
      branchId: clinic.branchId as string | null,
      ...changes,
    },
  ],
});

describe("working hours", () => {
  it("are saved as the local time, not UTC (TIME-07)", async () => {
    await setWorkingHours(doctor.actor, week());
    const [row] = await db.$queryRaw<object[]>`
      SELECT weekday, start_time::text, end_time::text, timezone, visit_type::text
      FROM availability_rules WHERE doctor_id = ${doctor.doctorId}::uuid`;
    expect(row).toEqual({
      weekday: 1,
      start_time: "17:00:00",
      end_time: "21:00:00",
      timezone: "Africa/Cairo",
      visit_type: "IN_CLINIC",
    });
    expect(await getDoctorSchedule(doctor.actor)).toMatchObject(week());
  });

  it("replace the week that was there", async () => {
    await setWorkingHours(doctor.actor, week());
    const video = week({ weekday: 3, endTime: "00:00", branchId: null });
    await Promise.all([
      setWorkingHours(doctor.actor, video),
      setWorkingHours(doctor.actor, video),
    ]);
    const { hours } = await getDoctorSchedule(doctor.actor);
    expect(hours).toEqual(video.hours);
  });

  it("are only in clinics the doctor works in", async () => {
    await setWorkingHours(doctor.actor, week());
    const other = await createTestClinic("other");
    await expect(
      setWorkingHours(doctor.actor, week({ branchId: other.branchId })),
    ).rejects.toMatchObject(NOT_FOUND);
    // The old week is still there.
    const { hours } = await getDoctorSchedule(doctor.actor);
    expect(hours).toEqual(week().hours);
  });
});

describe("days that are different", () => {
  const daysOff = {
    type: "TIME_OFF",
    from: "2099-04-01",
    to: "2099-04-02",
    reason: "Holiday",
  } as const;

  it("are whole days in Cairo, and say how many visits are booked then", async () => {
    const patient = await createTestPatient("patient");
    const book = (startsAt: string, status: "CONFIRMED" | "CANCELLED") =>
      db.appointment.create({
        data: {
          doctorId: doctor.doctorId,
          patientId: patient.patientId,
          visitType: "TELEHEALTH",
          source: "PATIENT_APP",
          bookedById: patient.userId,
          startsAt: new Date(`${startsAt}:00Z`),
          endsAt: new Date(`${startsAt}:30Z`),
          status,
        },
      });
    await book("2099-04-01T15:00", "CONFIRMED");
    await book("2099-04-02T15:00", "CANCELLED");
    await book("2099-04-04T15:00", "CONFIRMED");

    expect(await addScheduleException(doctor.actor, daysOff)).toEqual({
      bookedCount: 1,
    });
    const { exceptions } = await getDoctorSchedule(doctor.actor);
    expect(exceptions).toMatchObject([
      {
        type: "TIME_OFF",
        startsAt: new Date("2099-03-31T22:00:00Z"),
        endsAt: new Date("2099-04-02T22:00:00Z"),
        reason: "Holiday",
      },
    ]);
  });

  it("can be extra hours in one place", async () => {
    const extra = {
      type: "EXTRA_HOURS",
      date: "2099-01-05",
      startTime: "20:00",
      endTime: "00:00",
      branchId: clinic.branchId,
      reason: "",
    } as const;
    await addScheduleException(doctor.actor, extra);
    const { exceptions } = await getDoctorSchedule(doctor.actor);
    expect(exceptions).toMatchObject([
      {
        visitType: "IN_CLINIC",
        branchId: clinic.branchId,
        startsAt: new Date("2099-01-05T18:00:00Z"),
        endsAt: new Date("2099-01-05T22:00:00Z"),
      },
    ]);
    const other = await createTestClinic("other");
    await expect(
      addScheduleException(doctor.actor, {
        ...extra,
        branchId: other.branchId,
      }),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("can only be removed by the doctor they belong to", async () => {
    await addScheduleException(doctor.actor, daysOff);
    const { exceptions } = await getDoctorSchedule(doctor.actor);
    const { id } = exceptions[0]!;
    const other = await createTestDoctor("other");
    await expect(
      removeScheduleException(other.actor, id),
    ).rejects.toMatchObject(NOT_FOUND);
    await removeScheduleException(doctor.actor, id);
    expect((await getDoctorSchedule(doctor.actor)).exceptions).toEqual([]);
  });
});
