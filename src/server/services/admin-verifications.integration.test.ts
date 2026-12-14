import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import { getStartPath } from "~/server/lib/portal-access";
import {
  countWaiting,
  getLicenseUrl,
  getRefusalReason,
  getVerification,
  listVerifications,
  reviewVerification,
} from "~/server/services/admin-verifications";
import { getPublicDoctor } from "~/server/services/doctor-directory";
import { catchEmails, type SentEmail } from "~/server/test/auth-client";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();
afterEach(() => vi.unstubAllGlobals());

let sent: SentEmail[];
let actor: Parameters<typeof getLicenseUrl>[0];

const createUser = (name: string, role: "ADMIN" | "DOCTOR" | "CLINIC_OWNER") =>
  db.user.create({
    data: {
      name,
      email: `${randomUUID()}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
      role,
      status: role === "ADMIN" ? "APPROVED" : "PENDING",
    },
  });
const license = (ownerUserId: string) => ({
  create: {
    ownerUserId,
    purpose: "LICENSE",
    bucket: "licenses",
    storageKey: randomUUID(),
    mimeType: "application/pdf",
    sizeBytes: 100,
    sha256: "0".repeat(64),
    status: "READY",
    originalName: "license.pdf",
  } as const,
});

async function createDoctor(name = "Amr Khaled") {
  const user = await createUser(name, "DOCTOR");
  const doctor = await db.doctor.create({
    data: {
      userId: user.id,
      licenseNumber: `EG-${name}`,
      verificationRequests: {
        create: { subjectType: "DOCTOR", licenseFile: license(user.id) },
      },
    },
    include: { verificationRequests: true },
  });
  return {
    userId: user.id,
    doctorId: doctor.id,
    requestId: doctor.verificationRequests[0]!.id,
  };
}

async function createClinic(ownerUserId: string) {
  const clinic = await db.clinic.create({
    data: {
      ownerUserId,
      nameAr: "عيادة المعادي",
      nameEn: "Maadi Clinic",
      licenseNumber: "CL-1",
      verificationRequests: {
        create: { subjectType: "CLINIC", licenseFile: license(ownerUserId) },
      },
    },
    include: { verificationRequests: true },
  });
  return {
    clinicId: clinic.id,
    requestId: clinic.verificationRequests[0]!.id,
  };
}

const getUser = (id: string) => db.user.findUniqueOrThrow({ where: { id } });
const getActions = async () =>
  (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map(
    ({ action }) => action,
  );

beforeEach(async () => {
  sent = catchEmails();
  const admin = await createUser("Admin", "ADMIN");
  actor = {
    actorUserId: admin.id,
    actorRole: "ADMIN",
    ip: null,
    userAgent: null,
  };
});

describe("the queue", () => {
  it("shows who waits, and finds them by name or license", async () => {
    const { requestId } = await createDoctor();
    const owner = await createUser("Owner", "CLINIC_OWNER");
    const clinic = await createClinic(owner.id);
    const list = async (changes: object) =>
      (
        await listVerifications({ status: "PENDING", limit: 20, ...changes })
      ).items.map(({ id }) => id);
    expect(await countWaiting()).toBe(2);
    expect(await list({})).toEqual([clinic.requestId, requestId]);
    expect(await list({ subject: "DOCTOR" })).toEqual([requestId]);
    expect(await list({ search: "amr" })).toEqual([requestId]);
    expect(await list({ search: "المعادي" })).toEqual([clinic.requestId]);
    expect(await list({ search: "cl-1" })).toEqual([clinic.requestId]);
    expect(await list({ status: "APPROVED" })).toEqual([]);
    expect(await getVerification(requestId)).toMatchObject({
      licenseNumber: "EG-Amr Khaled",
      person: { name: "Amr Khaled" },
      clinic: null,
    });
  });

  it("logs every time a license is opened", async () => {
    const { requestId } = await createDoctor();
    vi.unstubAllGlobals();
    // The file isn't really stored, but the log comes first.
    await getLicenseUrl(actor, requestId).catch(() => undefined);
    expect(await getActions()).toEqual(["FILE_URL_ISSUED"]);
  });
});

describe("a decision", () => {
  it("lets a doctor in, and takes it back later", async () => {
    const { userId, doctorId, requestId } = await createDoctor();
    expect(getStartPath(await getUser(userId))).toBe("/under-review");

    await reviewVerification(actor, { requestId, decision: "APPROVED" });
    expect(getStartPath(await getUser(userId))).toBe("/doctor");
    expect(
      await db.doctor.findUniqueOrThrow({ where: { id: doctorId } }),
    ).toMatchObject({
      verificationStatus: "APPROVED",
      verifiedById: actor.actorUserId,
    });

    await reviewVerification(actor, {
      requestId,
      decision: "REVOKED",
      reason: "The license has ended",
    });
    expect(getStartPath(await getUser(userId))).toBe("/under-review");
    expect(await getRefusalReason(userId)).toBe("The license has ended");
    expect(
      await db.doctor.findUniqueOrThrow({ where: { id: doctorId } }),
    ).toMatchObject({ verificationStatus: "REVOKED", verifiedAt: null });

    expect(await getActions()).toEqual(["LICENSE_APPROVED", "LICENSE_REVOKED"]);
    expect(await db.notification.count({ where: { userId } })).toBe(2);
    expect(sent).toHaveLength(2);
    // The reason is only in the app.
    expect(JSON.stringify(sent)).not.toContain("has ended");
  });

  it("is only made once", async () => {
    const { requestId } = await createDoctor();
    const answers = await Promise.allSettled([
      reviewVerification(actor, { requestId, decision: "APPROVED" }),
      reviewVerification(actor, { requestId, decision: "APPROVED" }),
    ]);
    const failed = answers.filter(({ status }) => status === "rejected");
    expect(failed).toMatchObject([{ reason: { code: "CONFLICT" } }]);
    await expect(
      reviewVerification(actor, {
        requestId: randomUUID(),
        decision: "APPROVED",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("opens the portal of a clinic's owner", async () => {
    const owner = await createUser("Owner", "CLINIC_OWNER");
    const { requestId } = await createClinic(owner.id);
    await reviewVerification(actor, { requestId, decision: "APPROVED" });
    expect(getStartPath(await getUser(owner.id))).toBe("/clinic");
  });

  it("about a doctor's clinic leaves the doctor alone", async () => {
    const { userId, requestId } = await createDoctor();
    await reviewVerification(actor, { requestId, decision: "APPROVED" });
    const clinic = await createClinic(userId);
    await reviewVerification(actor, {
      requestId: clinic.requestId,
      decision: "REJECTED",
      reason: "Not readable",
    });
    expect(getStartPath(await getUser(userId))).toBe("/doctor");
  });

  it.each(["SUSPENDED", "CLOSED"] as const)(
    "never opens a %s account",
    async (status) => {
      const { userId, requestId } = await createDoctor();
      await db.user.update({
        where: { id: userId },
        data: { status },
      });
      await reviewVerification(actor, { requestId, decision: "APPROVED" });
      expect((await getUser(userId)).status).toBe(status);
    },
  );
});

it("shows and hides a doctor at once, also when the page was just opened (UI-15)", async () => {
  const { doctorId, requestId } = await createDoctor();
  expect(await getPublicDoctor(doctorId)).toBeNull();
  await reviewVerification(actor, { requestId, decision: "APPROVED" });
  expect(await getPublicDoctor(doctorId)).toMatchObject({ id: doctorId });
  await reviewVerification(actor, {
    requestId,
    decision: "REVOKED",
    reason: "The license has ended",
  });
  expect(await getPublicDoctor(doctorId)).toBeNull();
});
