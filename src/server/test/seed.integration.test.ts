import { afterAll, describe, expect, it } from "vitest";

import { db } from "~/server/db";

import { seedFirstAdmin } from "../../../prisma/seed/admin";
import { createSeedClient } from "../../../prisma/seed/client";
import { seedFakeData, seedManyAppointments } from "../../../prisma/seed/fake";
import { seedReferenceData } from "../../../prisma/seed/reference";
import { AREAS, SPECIALTIES } from "../../../prisma/seed/reference-data";
import { getTestDatabaseUrl } from "../../../prisma/test-database-url";
import { setupTestDatabase } from "./database";

setupTestDatabase();

const seedClient = createSeedClient(getTestDatabaseUrl());
afterAll(() => seedClient.$disconnect());

describe("reference data seed", () => {
  it("adds every specialty and area, and is safe to run again", async () => {
    await seedReferenceData(seedClient);
    await db.specialty.update({
      where: { slug: "cardiology" },
      data: { nameEn: "Old name" },
    });
    const before = await db.area.findMany({ orderBy: { id: "asc" } });

    await seedReferenceData(seedClient);

    expect(await db.specialty.count()).toBe(SPECIALTIES.length);
    expect(await db.area.count()).toBe(AREAS.length);
    const cardiology = await db.specialty.findUniqueOrThrow({
      where: { slug: "cardiology" },
    });
    expect(cardiology.nameEn).toBe("Cardiology");
    // The same rows, because clinics and doctors will point at these ids.
    const after = await db.area.findMany({ orderBy: { id: "asc" } });
    expect(after.map((area) => area.id)).toEqual(before.map((area) => area.id));
  });
});

describe("the first admin (AUTH-02)", () => {
  it("is only added while there is no admin", async () => {
    expect(await seedFirstAdmin(seedClient, " Boss@Example.test ")).toBe(true);
    expect(await seedFirstAdmin(seedClient, "other@example.test")).toBe(false);
    const admins = await db.user.findMany({
      where: { role: "ADMIN" },
      include: { accounts: true },
    });
    expect(admins).toMatchObject([
      { email: "boss@example.test", status: "APPROVED", accounts: [] },
    ]);
  });
});

describe("fake data seed", () => {
  it("fills an empty database, once", async () => {
    await seedReferenceData(seedClient);
    expect(await seedFakeData(seedClient)).toBe(true);
    expect(await seedFakeData(seedClient)).toBe(false);

    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(1);
    expect(
      await db.doctor.count({
        where: { verificationStatus: "APPROVED", user: { status: "APPROVED" } },
      }),
    ).toBe(10);
    expect(await db.clinic.count()).toBe(2);
    expect(await db.clinicBranch.count()).toBe(4);
    expect(await db.patient.count()).toBe(30);
    expect(await db.appointment.count()).toBe(60);

    const everyPatient = await db.patient.findMany({
      include: { medicalRecords: true, consents: true },
    });
    for (const patient of everyPatient) {
      expect(patient.medicalRecords.length).toBeGreaterThanOrEqual(3);
      expect(patient.consents).toHaveLength(1);
    }
  });

  it("adds many past appointments that leave the future free", async () => {
    await seedReferenceData(seedClient);
    await seedFakeData(seedClient);
    const before = await db.appointment.count({
      where: { startsAt: { gt: new Date() } },
    });
    expect(await seedManyAppointments(seedClient, 500)).toBe(500);
    expect(await seedManyAppointments(seedClient, 500)).toBe(0);
    expect(
      await db.appointment.count({ where: { startsAt: { gt: new Date() } } }),
    ).toBe(before);
  });
});
