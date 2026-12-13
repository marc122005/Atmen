import { beforeEach, describe, expect, it } from "vitest";

import type { DirectoryFilters } from "~/schemas/directory";
import { db } from "~/server/db";
import {
  forgetDirectory,
  getPublicDoctor,
  searchDoctors,
} from "~/server/services/doctor-directory";
import { updateDoctorFees } from "~/server/services/doctor-profile";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor } from "~/server/test/people";

setupTestDatabase();

const search = async (filters: Partial<DirectoryFilters> = {}) => {
  const { items } = await searchDoctors({
    filters: {
      name: "",
      specialtyId: null,
      areaId: null,
      isVideo: false,
      minFee: null,
      maxFee: null,
      ...filters,
    },
    limit: 20,
  });
  return items.map(({ name }) => name);
};

let dentistry: string;
let heliopolis: Awaited<ReturnType<typeof createTestClinic>>;
let maadi: Awaited<ReturnType<typeof createTestClinic>>;

async function createDoctor(
  name: string,
  clinic: typeof heliopolis,
  data: { ratingAvg?: number; specialtyId?: string; fee?: number } = {},
) {
  const doctor = await createTestDoctor(name);
  await db.doctor.update({
    where: { id: doctor.doctorId },
    data: {
      ratingAvg: data.ratingAvg ?? 0,
      feeInClinicPiasters: data.fee,
      specialties: data.specialtyId
        ? { create: { specialtyId: data.specialtyId, isPrimary: true } }
        : undefined,
    },
  });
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
    bufferMinutes: 0,
    hours: [
      {
        weekday: 1,
        startTime: "17:00",
        endTime: "21:00",
        branchId: clinic.branchId,
      },
    ],
  });
  return doctor;
}

const areaOf = async ({ branchId }: typeof heliopolis) =>
  (await db.clinicBranch.findUniqueOrThrow({ where: { id: branchId } })).areaId;

beforeEach(async () => {
  await forgetDirectory();
  heliopolis = await createTestClinic("heliopolis");
  maadi = await createTestClinic("maadi");
  const specialty = await db.specialty.create({
    data: { slug: "dentistry", nameAr: "أسنان", nameEn: "Dentistry" },
  });
  dentistry = specialty.id;
});

describe("the directory", () => {
  it("finds a dentist in Heliopolis, the best rated first", async () => {
    const teeth = { specialtyId: dentistry };
    await createDoctor("good", heliopolis, { ...teeth, ratingAvg: 4.2 });
    await createDoctor("best", heliopolis, { ...teeth, ratingAvg: 4.9 });
    await createDoctor("far", maadi, teeth);
    await createDoctor("heart", heliopolis);
    const areaId = await areaOf(heliopolis);
    expect(await search({ ...teeth, areaId })).toEqual(["best", "good"]);
    expect(await search({ areaId })).toHaveLength(3);
    expect(await search(teeth)).toHaveLength(3);
    expect(await search({ name: "BES" })).toEqual(["best"]);
  });

  it("finds doctors by what they charge", async () => {
    const { actor } = await createDoctor("cheap", maadi, { fee: 20_000 });
    await createDoctor("costly", maadi, { fee: 90_000 });
    await createDoctor("unknown", maadi);
    expect(await search({ maxFee: 50_000 })).toEqual(["cheap"]);
    expect(await search({ minFee: 50_000 })).toEqual(["costly"]);
    expect(await search({ isVideo: true })).toEqual([]);
    // It is there at once, although the answer above was remembered (PERF-02).
    await updateDoctorFees(actor, {
      inClinic: 20_000,
      telehealth: 60_000,
      acceptsVideo: true,
    });
    expect(await search({ isVideo: true })).toEqual(["cheap"]);
    expect(await search({ isVideo: true, maxFee: 50_000 })).toEqual([]);
  });

  it("goes on after the last doctor of a page", async () => {
    for (const name of ["a", "b", "c"]) await createDoctor(name, maadi);
    const filters = {
      name: "",
      specialtyId: null,
      areaId: null,
      isVideo: false,
      minFee: null,
      maxFee: null,
    };
    const first = await searchDoctors({ filters, limit: 2 });
    const second = await searchDoctors({
      filters,
      limit: 2,
      cursor: first.nextCursor,
    });
    const names = [...first.items, ...second.items].map(({ name }) => name);
    expect(names).toEqual(["a", "b", "c"]);
    expect(second.nextCursor).toBeNull();
  });
});

describe("a doctor who isn't approved", () => {
  it("is never shown (UI-15)", async () => {
    const pending = await createDoctor("pending", maadi);
    const suspended = await createDoctor("suspended", maadi);
    expect(await search()).toHaveLength(2);
    await db.doctor.update({
      where: { id: pending.doctorId },
      data: { verificationStatus: "PENDING" },
    });
    await db.user.update({
      where: { id: suspended.userId },
      data: { status: "SUSPENDED" },
    });
    await forgetDirectory();
    expect(await search()).toEqual([]);
    expect(await search({ name: "pend" })).toEqual([]);
    expect(await getPublicDoctor(pending.doctorId)).toBeNull();
    expect(await getPublicDoctor(suspended.doctorId)).toBeNull();
  });
});

describe("the page of a doctor", () => {
  it("only has public facts and approved clinics", async () => {
    const { doctorId } = await createDoctor("doctor", maadi, {
      fee: 30_000,
      specialtyId: dentistry,
    });
    expect(await getPublicDoctor(doctorId)).toEqual({
      id: doctorId,
      name: "doctor",
      title: null,
      bioAr: null,
      bioEn: null,
      yearsExperience: null,
      feeInClinicPiasters: 30_000,
      feeTelehealthPiasters: null,
      ratingAvg: 0,
      ratingCount: 0,
      specialties: [{ nameAr: "أسنان", nameEn: "Dentistry" }],
      places: [
        {
          id: maadi.branchId,
          addressLine: "maadi",
          area: { nameAr: "maadi", nameEn: "maadi" },
          clinic: { nameAr: "maadi", nameEn: "maadi" },
        },
      ],
    });
    await db.clinic.update({
      where: { id: maadi.clinicId },
      data: { verificationStatus: "PENDING" },
    });
    await forgetDirectory();
    expect((await getPublicDoctor(doctorId))?.places).toEqual([]);
    expect(await search({ areaId: await areaOf(maadi) })).toEqual([]);
  });
});
