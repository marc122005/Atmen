import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import { assertConsent } from "~/server/services/consent";
import {
  catchEmails,
  createBrowser,
  getHeaders,
  signUpBody,
} from "~/server/test/auth-client";
import { setupTestDatabase } from "~/server/test/database";
import { deleteStoredFiles, uploadLicense } from "~/server/test/files";

setupTestDatabase();

beforeEach(() => {
  clearAttempts();
  catchEmails();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await deleteStoredFiles();
});

/** Signs up and in for real, with an approved account. */
async function signUp(email: string, changes: object = {}) {
  const browser = createBrowser();
  const body = signUpBody({ email, ...changes });
  await browser.post("/sign-up/email", body);
  const { id } = await db.user.update({
    where: { email },
    data: { emailVerified: true, status: "APPROVED" },
  });
  await browser.post("/sign-in/email", { email, password: body.password });
  const call = async () =>
    createCaller(await createTRPCContext({ headers: getHeaders(browser) }));
  return { userId: id, call };
}

describe("consent router", () => {
  it("takes a request from the doctor and the answer from the patient", async () => {
    const patient = await signUp("patient@example.test");
    const { id: specialtyId } = await db.specialty.create({
      data: { slug: "test", nameAr: "Test", nameEn: "Test" },
    });
    const doctor = await signUp("doctor@example.test", {
      accountType: "DOCTOR",
      specialtyId,
      licenseNumber: "D-1",
      licenseFile: await uploadLicense(),
    });
    await db.user.update({
      where: { id: doctor.userId },
      data: { twoFactorEnabled: true },
    });
    const { id: doctorId } = await db.doctor.update({
      where: { userId: doctor.userId },
      data: { verificationStatus: "APPROVED" },
    });
    const { id: patientId } = await db.patient.findUniqueOrThrow({
      where: { userId: patient.userId },
    });
    await db.appointment.create({
      data: {
        doctorId,
        patientId,
        bookedById: patient.userId,
        visitType: "TELEHEALTH",
        source: "PATIENT_APP",
        startsAt: new Date("2026-09-21T10:00:00Z"),
        endsAt: new Date("2026-09-21T10:30:00Z"),
      },
    });

    const request = {
      patientId,
      scopes: ["LABS" as const, "LABS" as const],
      purpose: " Follow-up ",
      durationDays: 7,
    };
    const asDoctor = await doctor.call();
    const asPatient = await patient.call();
    const { id } = await asDoctor.consent.requestAccess(request);
    expect(await db.consent.findUnique({ where: { id } })).toMatchObject({
      scopes: ["LABS"],
      purpose: "Follow-up",
    });

    const yes = { consentId: id, scopes: request.scopes, durationDays: 7 };
    // Each side can only do its own part (AUTHZ-01).
    const FORBIDDEN = { code: "FORBIDDEN" };
    await expect(asDoctor.consent.approve(yes)).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(
      asPatient.consent.requestAccess(request),
    ).rejects.toMatchObject(FORBIDDEN);

    await asPatient.consent.approve(yes);
    const open = () =>
      assertConsent({
        actor: {
          actorUserId: doctor.userId,
          actorRole: "DOCTOR",
          ip: null,
          userAgent: null,
        },
        patientId,
        scope: "LABS",
      });
    await open();
    await asPatient.consent.revoke({ consentId: id });
    await expect(open()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses wrong input", async () => {
    const asPatient = await (await signUp("patient@example.test")).call();
    const yes = {
      consentId: crypto.randomUUID(),
      scopes: ["LABS" as const],
      durationDays: 7,
    };
    for (const change of [
      { scopes: [] },
      { durationDays: 0 },
      { durationDays: 366 },
      { durationDays: 1.5 },
      { consentId: "1" },
    ])
      await expect(
        asPatient.consent.approve({ ...yes, ...change }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(asPatient.consent.approve(yes)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
