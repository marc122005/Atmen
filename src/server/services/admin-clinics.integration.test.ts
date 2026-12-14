import { beforeEach, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import {
  listClinics,
  reopenClinic,
  suspendClinic,
} from "~/server/services/admin-clinics";
import { getRefusalReason } from "~/server/services/admin-verifications";
import { getPublicDoctor } from "~/server/services/doctor-directory";
import { catchEmails, type SentEmail } from "~/server/test/auth-client";
import { setupTestDatabase } from "~/server/test/database";

vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

let sent: SentEmail[];
let actor: Parameters<typeof suspendClinic>[0];
let clinicId: string;
let ownerId: string;

beforeEach(async () => {
  sent = catchEmails();
  const admin = await db.user.create({
    data: {
      name: "Boss",
      email: "boss@example.test",
      role: "ADMIN",
      status: "APPROVED",
    },
  });
  actor = {
    actorUserId: admin.id,
    actorRole: "ADMIN",
    ip: null,
    userAgent: null,
  };
  const governorate = await db.area.findFirst();
  const owner = await db.user.create({
    data: {
      name: "Mona",
      email: "mona@example.test",
      role: "CLINIC_OWNER",
      status: "APPROVED",
    },
  });
  ownerId = owner.id;
  const areaId =
    governorate?.id ??
    (
      await db.area.create({
        data: {
          governorate: "CAIRO",
          nameAr: "المعادي",
          nameEn: "Maadi",
          slug: "maadi",
        },
      })
    ).id;
  const clinic = await db.clinic.create({
    data: {
      ownerUserId: owner.id,
      nameAr: "عيادة القلب",
      nameEn: "Heart Clinic",
      licenseNumber: "C-1",
      verificationStatus: "APPROVED",
      branches: {
        create: { name: "Main", isMain: true, addressLine: "1 Road 9", areaId },
      },
      members: {
        create: { userId: owner.id, memberRole: "OWNER", status: "ACTIVE" },
      },
    },
  });
  clinicId = clinic.id;
});

it("lists clinics with how big they are, and finds one by name or license", async () => {
  const find = async (changes: object) =>
    (await listClinics({ limit: 20, ...changes })).items;
  expect(await find({ search: "heart" })).toMatchObject([
    {
      nameEn: "Heart Clinic",
      verificationStatus: "APPROVED",
      branchCount: 1,
      doctorCount: 0,
      staffCount: 0,
      owner: { name: "Mona" },
    },
  ]);
  expect(await find({ search: "c-1" })).toHaveLength(1);
  expect(await find({ search: "nothing" })).toEqual([]);
  expect(await find({ status: "REVOKED" })).toEqual([]);
});

it("closes a clinic and opens it again", async () => {
  await suspendClinic(actor, { listedId: clinicId, reason: "Complaints" });
  const getOwner = () => db.user.findUniqueOrThrow({ where: { id: ownerId } });
  const getClinic = () =>
    db.clinic.findUniqueOrThrow({ where: { id: clinicId } });
  expect((await getClinic()).verificationStatus).toBe("REVOKED");
  expect((await getOwner()).status).toBe("REJECTED");
  // It was never reviewed with a file, so there is no reason to show.
  expect(await getRefusalReason(ownerId)).toBeNull();
  await expect(
    suspendClinic(actor, { listedId: clinicId, reason: "Again" }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });

  await reopenClinic(actor, clinicId);
  expect((await getClinic()).verificationStatus).toBe("APPROVED");
  expect((await getOwner()).status).toBe("APPROVED");
  expect(sent.map(({ to }) => to)).toEqual([
    "mona@example.test",
    "mona@example.test",
  ]);
  const log = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } });
  expect(log.map(({ action, resourceId }) => [action, resourceId])).toEqual([
    ["LICENSE_REVOKED", clinicId],
    ["LICENSE_APPROVED", clinicId],
  ]);
});

it("leaves the owner's account open when they have another clinic", async () => {
  await db.clinic.create({
    data: {
      ownerUserId: ownerId,
      nameAr: "ب",
      nameEn: "B",
      licenseNumber: "C-2",
      verificationStatus: "APPROVED",
    },
  });
  await suspendClinic(actor, { listedId: clinicId, reason: "Complaints" });
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: ownerId } })).status,
  ).toBe("APPROVED");
});

it("takes a suspended clinic off the pages of its doctors at once (UI-15)", async () => {
  const { id: branchId } = await db.clinicBranch.findFirstOrThrow({
    where: { clinicId },
  });
  const { doctor } = await db.user.create({
    data: {
      name: "Amr Khaled",
      email: "amr@example.test",
      role: "DOCTOR",
      status: "APPROVED",
      clinicMemberships: {
        create: { clinicId, memberRole: "DOCTOR", status: "ACTIVE" },
      },
      doctor: {
        create: {
          licenseNumber: "EG-1",
          verificationStatus: "APPROVED",
          availabilityRules: {
            create: {
              clinicId,
              branchId,
              visitType: "IN_CLINIC",
              weekday: 1,
              startTime: new Date("1970-01-01T17:00:00Z"),
              endTime: new Date("1970-01-01T21:00:00Z"),
              slotMinutes: 30,
              validFrom: new Date("2026-01-01"),
            },
          },
        },
      },
    },
    include: { doctor: true },
  });
  const countPlaces = async () =>
    (await getPublicDoctor(doctor!.id))?.places.length;
  expect(await countPlaces()).toBe(1);
  await suspendClinic(actor, { listedId: clinicId, reason: "License ended" });
  expect(await countPlaces()).toBe(0);
  await reopenClinic(actor, clinicId);
  expect(await countPlaces()).toBe(1);
});
