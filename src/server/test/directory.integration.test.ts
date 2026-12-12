import { describe, expect, it } from "vitest";

import { db } from "~/server/db";

import { seedReferenceData } from "../../../prisma/seed/reference";
import { AREAS, SPECIALTIES } from "../../../prisma/seed/reference-data";
import { setupTestDatabase } from "./database";

setupTestDatabase();

const createUser = (email: string, role: "PATIENT" | "DOCTOR" = "PATIENT") =>
  db.user.create({ data: { name: "Test", email, role } });

const createPatient = async (
  createdById: string,
  data: { mrn: string; userId?: string; nationalIdHash?: string },
) =>
  db.patient.create({
    data: {
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById,
      ...data,
    },
  });

const createDoctor = async () => {
  const user = await createUser("doctor@example.test", "DOCTOR");
  return db.doctor.create({
    data: { userId: user.id, licenseNumber: "TEST-1" },
  });
};

describe("patients", () => {
  it("keeps a file for a child who has no account", async () => {
    const parent = await createUser("parent@example.test");
    await createPatient(parent.id, { mrn: "MRN-1", userId: parent.id });
    const child = await createPatient(parent.id, { mrn: "MRN-2" });
    expect(child.userId).toBeNull();
  });

  it("stores the date of birth as a plain date", async () => {
    const user = await createUser("patient@example.test");
    const patient = await createPatient(user.id, { mrn: "MRN-1" });
    const [row] = await db.$queryRaw<[{ date: string }]>`
      SELECT date_of_birth::text AS date FROM patients WHERE id = ${patient.id}::uuid`;
    expect(row.date).toBe("1992-03-14");
  });

  it("allows one file per account and per national ID", async () => {
    const user = await createUser("patient@example.test");
    await createPatient(user.id, {
      mrn: "MRN-1",
      userId: user.id,
      nationalIdHash: "same",
    });
    await expect(
      createPatient(user.id, { mrn: "MRN-2", userId: user.id }),
    ).rejects.toMatchObject({ code: "P2002" });
    await expect(
      createPatient(user.id, { mrn: "MRN-3", nationalIdHash: "same" }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("never disappears with the account (PRIV-07)", async () => {
    const user = await createUser("patient@example.test");
    await createPatient(user.id, { mrn: "MRN-1", userId: user.id });
    await expect(
      db.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("doctors", () => {
  it("starts unverified and unrated", async () => {
    expect(await createDoctor()).toMatchObject({
      verificationStatus: "PENDING",
      verifiedAt: null,
      ratingCount: 0,
    });
  });

  it("rejects a negative fee and an impossible rating", async () => {
    const { id } = await createDoctor();
    for (const data of [
      { feeInClinicPiasters: -1 },
      { feeTelehealthPiasters: -1 },
      { ratingAvg: 5.01 },
    ]) {
      await expect(db.doctor.update({ where: { id }, data })).rejects.toThrow(
        /doctors_/,
      );
    }
  });
});

describe("verification requests", () => {
  const clinicId = "019b0000-0000-7000-8000-000000000002";

  it("belongs to the doctor or the clinic it says it does", async () => {
    const doctor = await createDoctor();
    const { id: licenseFileId } = await db.file.create({
      data: {
        ownerUserId: doctor.userId,
        bucket: "licenses",
        storageKey: "test",
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "test",
        purpose: "LICENSE",
      },
    });
    const request = await db.verificationRequest.create({
      data: { subjectType: "DOCTOR", doctorId: doctor.id, licenseFileId },
    });
    expect(request.status).toBe("PENDING");

    for (const data of [
      { subjectType: "DOCTOR" as const },
      { subjectType: "DOCTOR" as const, clinicId },
      { subjectType: "CLINIC" as const, doctorId: doctor.id },
      { subjectType: "CLINIC" as const, doctorId: doctor.id, clinicId },
    ]) {
      await expect(
        db.verificationRequest.create({ data: { ...data, licenseFileId } }),
      ).rejects.toThrow(/verification_requests_one_subject/);
    }
  });
});

describe("reference data seed", () => {
  it("adds every specialty and area, and is safe to run again", async () => {
    await seedReferenceData(db);
    await db.specialty.update({
      where: { slug: "cardiology" },
      data: { nameEn: "Old name" },
    });
    const before = await db.area.findMany({ orderBy: { id: "asc" } });

    await seedReferenceData(db);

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
