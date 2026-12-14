import { beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { blindIndex, encrypt } from "~/server/lib/encryption";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  catchEmails,
  createBrowser,
  signUpBody,
} from "~/server/test/auth-client";
import { signUp } from "~/server/test/callers";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

import { reactivateAccount } from "./admin-users";
import { findCard, openCard } from "./break-glass";
import { assertConsent, requestAccess } from "./consent";
import { hasFamilyAccess } from "./family-access";

vi.mock("next/server", async (original) => ({
  ...(await original<object>()),
  after: vi.fn(),
}));

setupTestDatabase();
beforeEach(() => {
  clearAttempts();
  catchEmails();
});

const EMAIL = "salma@example.test";
const { password } = signUpBody();
const DAY = 24 * 60 * 60_000;
const refused = { code: "NOT_FOUND" };

const visitOf = (
  doctorId: string,
  patientId: string,
  bookedById: string,
  days: number,
  status: "CONFIRMED" | "COMPLETED" = "CONFIRMED",
) => {
  const startsAt = new Date(Date.now() + days * DAY);
  return db.appointment.create({
    data: {
      doctorId,
      patientId,
      bookedById,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    },
  });
};

/** A patient who shares their file with a doctor and a relative, and has a card and visits. */
async function setUp() {
  const { userId, browser, call } = await signUp(EMAIL);
  const { id: patientId } = await db.patient.findUniqueOrThrow({
    where: { userId },
  });
  const doctor = await createTestDoctor("doctor");
  const relative = await createTestPatient("relative");
  const upcoming = await visitOf(doctor.doctorId, patientId, userId, 2);
  const past = await visitOf(
    doctor.doctorId,
    patientId,
    userId,
    -2,
    "COMPLETED",
  );
  const consent = await db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      status: "ACTIVE",
      scopes: ["LABS"],
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + DAY),
    },
  });
  const link = await db.familyLink.create({
    data: {
      patientId,
      relativePatientId: relative.patientId,
      relationship: "SIBLING",
      invitedById: userId,
      status: "ACTIVE",
      proxyAccess: "VIEW",
      proxyScopes: ["LABS"],
    },
  });
  await db.emergencyProfile.create({
    data: {
      patientId,
      qrTokenHash: blindIndex("token"),
      qrTokenEnc: encrypt("token"),
    },
  });
  return {
    ...{ userId, browser, call, patientId, doctor, relative },
    ...{ upcoming, past, consent, link },
  };
}

describe("closing an account (PRIV-07)", () => {
  it("needs the right password, and only a few tries", async () => {
    const { userId, call } = await setUp();
    const caller = await call();
    for (let attempt = 0; attempt < 5; attempt++)
      await expect(
        caller.patient.closeAccount({ password: "wrong password" }),
      ).rejects.toMatchObject({ message: "INVALID_PASSWORD" });
    await expect(
      caller.patient.closeAccount({ password }),
    ).rejects.toMatchObject({ message: "TOO_MANY_ATTEMPTS" });
    expect(
      await db.user.findUniqueOrThrow({ where: { id: userId } }),
    ).toMatchObject({ status: "APPROVED" });
    expect(await db.session.count({ where: { userId } })).toBe(1);
  });

  it("signs out everywhere, ends all sharing and locks the file without deleting it", async () => {
    const { userId, browser, call, patientId, doctor, ...made } = await setUp();
    const records = await db.medicalRecord.create({
      data: {
        patientId,
        type: "VISIT_NOTE",
        scope: "VISITS",
        title: "Kept",
        source: "PATIENT_UPLOAD",
        occurredAt: new Date(),
        createdById: userId,
        clinicalNote: { create: { noteText: "Kept" } },
      },
    });
    await (await call()).patient.closeAccount({ password });

    expect((await browser.get("/get-session")).body).toBeNull();
    expect(await db.session.count({ where: { userId } })).toBe(0);
    // Also with the right password.
    const again = createBrowser();
    await again.post("/sign-in/email", { email: EMAIL, password });
    expect(await db.session.count({ where: { userId } })).toBe(0);

    const { upcoming, past, consent, link, relative } = made;
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: userId } })).status,
    ).toBe("CLOSED");
    const statusOf = async (id: string) =>
      (await db.appointment.findUniqueOrThrow({ where: { id } })).status;
    expect(await statusOf(upcoming.id)).toBe("CANCELLED");
    expect(await statusOf(past.id)).toBe("COMPLETED");
    expect(
      await db.notification.count({ where: { userId: doctor.userId } }),
    ).toBe(2);
    expect(
      await db.consent.findUniqueOrThrow({ where: { id: consent.id } }),
    ).toMatchObject({ status: "REVOKED", revokedById: userId });
    expect(
      await db.familyLink.findUniqueOrThrow({ where: { id: link.id } }),
    ).toMatchObject({ status: "REVOKED", proxyAccess: "NONE" });
    expect(await db.medicalRecord.count({ where: { id: records.id } })).toBe(1);
    expect(
      (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } }))
        .map(({ action }) => action)
        .slice(-4),
    ).toEqual([
      "CONSENT_REVOKED",
      "CONSENT_REVOKED",
      "ACCOUNT_CLOSED",
      "LOGIN_FAILED",
    ]);

    // Nobody gets back in, whatever is still in the database.
    await db.consent.update({
      where: { id: consent.id },
      data: { status: "ACTIVE" },
    });
    await db.familyLink.update({
      where: { id: link.id },
      data: { status: "ACTIVE", proxyAccess: "VIEW", proxyScopes: ["LABS"] },
    });
    await expect(
      assertConsent({ actor: doctor.actor, patientId, scope: "LABS" }),
    ).rejects.toMatchObject(refused);
    expect(
      await hasFamilyAccess(relative.userId, {
        patientId,
        scope: "LABS",
        need: "VIEW",
      }),
    ).toBe(false);
    expect(await findCard(doctor.userId, "token")).toBeNull();
    await expect(
      openCard(doctor.actor, { token: "token", reason: "UNCONSCIOUS" }),
    ).rejects.toMatchObject(refused);
    await db.consent.delete({ where: { id: consent.id } });
    await expect(
      requestAccess(doctor.actor, {
        patientId,
        scopes: ["LABS"],
        purpose: "Follow-up",
        durationDays: 7,
      }),
    ).rejects.toMatchObject(refused);
  });

  it("can be undone by an admin, without giving anyone their access back", async () => {
    const { userId, call, patientId, doctor } = await setUp();
    await (await call()).patient.closeAccount({ password });
    const admin = await db.user.create({
      data: { name: "Admin", email: "admin@example.test", role: "ADMIN" },
    });
    const actor: Actor = {
      actorUserId: admin.id,
      actorRole: "ADMIN",
      ip: null,
      userAgent: null,
    };
    await reactivateAccount(actor, userId);
    const browser = createBrowser();
    await browser.post("/sign-in/email", { email: EMAIL, password });
    expect(await db.session.count({ where: { userId } })).toBe(1);
    expect(await findCard(doctor.userId, "token")).not.toBeNull();
    await expect(
      assertConsent({ actor: doctor.actor, patientId, scope: "LABS" }),
    ).rejects.toMatchObject(refused);
  });

  it("does nothing at all when the audit log can't be written", async () => {
    const { userId, call, upcoming } = await setUp();
    const caller = await call();
    await db.$executeRaw`ALTER TABLE audit_logs ADD CONSTRAINT no_closing CHECK (action <> 'ACCOUNT_CLOSED') NOT VALID`;
    try {
      await expect(caller.patient.closeAccount({ password })).rejects.toThrow();
    } finally {
      await db.$executeRaw`ALTER TABLE audit_logs DROP CONSTRAINT no_closing`;
    }
    expect(await db.session.count({ where: { userId } })).toBe(1);
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id: upcoming.id } }),
    ).toMatchObject({ status: "CONFIRMED" });
  });
});
