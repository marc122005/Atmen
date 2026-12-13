import { beforeEach, describe, expect, it, vi } from "vitest";

import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { Prisma } from "../../../generated/prisma/client";

import {
  approveConsent,
  assertConsent,
  rejectConsent,
  requestAccess,
  revokeConsent,
} from "./consent";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
});

const book = (data: Partial<Prisma.AppointmentUncheckedCreateInput> = {}) =>
  db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId: patient.patientId,
      bookedById: patient.userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      startsAt: new Date("2026-09-21T10:00:00Z"),
      endsAt: new Date("2026-09-21T10:30:00Z"),
      ...data,
    },
  });

const ask = () =>
  requestAccess(doctor.actor, {
    patientId: patient.patientId,
    scopes: ["LABS", "IMAGING"],
    purpose: "Follow-up",
    durationDays: 30,
  });

/** A request that the patient has approved, for labs only. */
async function grant() {
  await book();
  const { id } = await ask();
  await approveConsent(patient.actor, {
    consentId: id,
    scopes: ["LABS"],
    durationDays: 7,
  });
  return id;
}

const openLabs = (actor = doctor.actor) =>
  assertConsent({ actor, patientId: patient.patientId, scope: "LABS" });

const getAudit = () =>
  db.auditLog.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      action: true,
      actorUserId: true,
      patientId: true,
      resourceId: true,
      metadata: true,
    },
  });

/** Refused, and the attempt is in the log. */
async function expectRefused(attempt: Promise<void>) {
  await expect(attempt).rejects.toMatchObject(NOT_FOUND);
  expect((await getAudit()).at(-1)).toMatchObject({
    action: "RECORD_VIEWED",
    metadata: { allowed: false },
  });
}

describe("assertConsent (AUTHZ-03, TEST-02)", () => {
  it("lets the doctor see what was shared, and logs it", async () => {
    await grant();
    await openLabs();
    expect((await getAudit()).at(-1)).toEqual({
      action: "RECORD_VIEWED",
      actorUserId: doctor.userId,
      patientId: patient.patientId,
      resourceId: patient.patientId,
      metadata: { scopes: ["LABS"], allowed: true },
    });
  });

  it("refuses without a consent", async () => {
    await expectRefused(openLabs());
    // Asking is not enough.
    await book();
    await ask();
    await expectRefused(openLabs());
  });

  it("refuses an expired consent, even if its status is still ACTIVE", async () => {
    const id = await grant();
    const now = new Date();
    await db.consent.update({
      where: { id },
      data: { startsAt: daysAfter(now, -2), expiresAt: daysAfter(now, -1) },
    });
    await expectRefused(openLabs());
  });

  it("refuses a revoked or deleted consent", async () => {
    const id = await grant();
    await openLabs();
    await revokeConsent(patient.actor, id);
    await expectRefused(openLabs());

    await db.consent.update({ where: { id }, data: { status: "ACTIVE" } });
    await openLabs();
    await db.consent.delete({ where: { id } });
    await expectRefused(openLabs());
  });

  it("refuses a part that was asked for but not shared", async () => {
    await grant();
    await expectRefused(
      assertConsent({
        actor: doctor.actor,
        patientId: patient.patientId,
        scope: "IMAGING",
      }),
    );
  });

  it("refuses a doctor who is not approved, or not any more", async () => {
    await grant();
    for (const status of ["PENDING", "REJECTED", "SUSPENDED"] as const) {
      await db.user.update({ where: { id: doctor.userId }, data: { status } });
      await expectRefused(openLabs());
    }
    await db.user.update({
      where: { id: doctor.userId },
      data: { status: "APPROVED" },
    });
    await openLabs();
    await db.doctor.update({
      where: { id: doctor.doctorId },
      data: { verificationStatus: "PENDING" },
    });
    await expectRefused(openLabs());
  });

  it("refuses everyone the consent is not for", async () => {
    await grant();
    const { actor: otherDoctor } = await createTestDoctor("other-doctor");
    await expectRefused(openLabs(otherDoctor));
    for (const actorRole of ["CLINIC_OWNER", "CLINIC_STAFF", "ADMIN"] as const)
      await expectRefused(openLabs({ ...doctor.actor, actorRole }));
    await expectRefused(openLabs({ ...doctor.actor, actorUserId: null }));
  });

  it("doesn't give a clinic's consent to one of its doctors", async () => {
    const { clinicId } = await createTestClinic("a");
    await db.clinicMember.create({
      data: {
        clinicId,
        userId: doctor.userId,
        memberRole: "DOCTOR",
        status: "ACTIVE",
      },
    });
    const now = new Date();
    await db.consent.create({
      data: {
        patientId: patient.patientId,
        granteeType: "CLINIC",
        granteeClinicId: clinicId,
        requestedById: doctor.userId,
        status: "ACTIVE",
        scopes: ["LABS"],
        startsAt: now,
        expiresAt: daysAfter(now, 7),
      },
    });
    await expectRefused(openLabs());
  });

  it("lets patients open their own file only", async () => {
    await openLabs(patient.actor);
    const { actor: otherPatient } = await createTestPatient("other-patient");
    await expectRefused(openLabs(otherPatient));
  });

  it("gives the same answer for a patient who doesn't exist", async () => {
    await expectRefused(
      assertConsent({
        actor: doctor.actor,
        patientId: crypto.randomUUID(),
        scope: "LABS",
      }),
    );
  });

  it("shows nothing when the log can't be written (AUDIT-01)", async () => {
    await grant();
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(openLabs()).rejects.toThrow("failed");
  });
});

describe("requestAccess", () => {
  it("waits for the patient's answer, and logs the request", async () => {
    await book();
    const { id } = await ask();
    expect(await db.consent.findUnique({ where: { id } })).toMatchObject({
      patientId: patient.patientId,
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      status: "REQUESTED",
      scopes: ["LABS", "IMAGING"],
      purpose: "Follow-up",
      requestedDurationDays: 30,
      expiresAt: null,
    });
    // The reason is free text, so it stays out of the log (AUDIT-02).
    expect(await getAudit()).toEqual([
      {
        action: "CONSENT_REQUESTED",
        actorUserId: doctor.userId,
        patientId: patient.patientId,
        resourceId: id,
        metadata: { scopes: ["LABS", "IMAGING"], durationDays: 30 },
      },
    ]);
  });

  it("needs an appointment with this patient", async () => {
    await expect(ask()).rejects.toMatchObject(NOT_FOUND);
    const { doctorId } = await createTestDoctor("other-doctor");
    await book({ doctorId });
    await book({ status: "CANCELLED" });
    await book({ status: "DECLINED" });
    await expect(ask()).rejects.toMatchObject(NOT_FOUND);
    const { id } = await book();
    await db.appointment.delete({ where: { id } });
    await expect(ask()).rejects.toMatchObject(NOT_FOUND);
    expect(await db.auditLog.count()).toBe(0);
  });

  it("needs an approved doctor", async () => {
    await book();
    await db.doctor.update({
      where: { id: doctor.doctorId },
      data: { verificationStatus: "PENDING" },
    });
    await expect(ask()).rejects.toMatchObject(NOT_FOUND);
    for (const { actor } of [patient, await createTestPatient("other")])
      await expect(
        requestAccess(actor, {
          patientId: patient.patientId,
          scopes: ["LABS"],
          purpose: "Curious",
          durationDays: 1,
        }),
      ).rejects.toMatchObject(NOT_FOUND);
  });

  it("is refused while another one is open", async () => {
    const id = await grant();
    const isOpen = { code: "CONFLICT", message: "CONSENT_ALREADY_OPEN" };
    await expect(ask()).rejects.toMatchObject(isOpen);

    // After the end a new request works, although no job has changed the status yet.
    const now = new Date();
    await db.consent.update({
      where: { id },
      data: { startsAt: daysAfter(now, -2), expiresAt: daysAfter(now, -1) },
    });
    await ask();
    expect(await db.consent.findUnique({ where: { id } })).toMatchObject({
      status: "EXPIRED",
    });
    await expect(ask()).rejects.toMatchObject(isOpen);
  });

  it("makes one request out of two at the same moment", async () => {
    await book();
    const results = await Promise.allSettled([ask(), ask()]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await db.consent.count()).toBe(1);
    expect(await db.auditLog.count()).toBe(1);
  });
});

describe("the patient's answer", () => {
  it("decides what is shared and until when", async () => {
    const id = await grant();
    const consent = await db.consent.findUniqueOrThrow({ where: { id } });
    expect(consent).toMatchObject({ status: "ACTIVE", scopes: ["LABS"] });
    expect(consent.expiresAt).toEqual(daysAfter(consent.startsAt!, 7));
    expect((await getAudit()).at(-1)).toEqual({
      action: "CONSENT_GRANTED",
      actorUserId: patient.userId,
      patientId: patient.patientId,
      resourceId: id,
      metadata: { scopes: ["LABS"], durationDays: 7 },
    });
  });

  it("can be no, and can be taken back", async () => {
    await book();
    const { id } = await ask();
    await rejectConsent(patient.actor, id);
    const next = await ask();
    await approveConsent(patient.actor, {
      consentId: next.id,
      scopes: ["LABS"],
      durationDays: 1,
    });
    await revokeConsent(patient.actor, next.id);

    expect(await db.consent.findUnique({ where: { id } })).toMatchObject({
      status: "REJECTED",
    });
    expect(
      await db.consent.findUnique({ where: { id: next.id } }),
    ).toMatchObject({ status: "REVOKED", revokedById: patient.userId });
    expect((await getAudit()).map(({ action }) => action)).toEqual([
      "CONSENT_REQUESTED",
      "CONSENT_REJECTED",
      "CONSENT_REQUESTED",
      "CONSENT_GRANTED",
      "CONSENT_REVOKED",
    ]);
  });

  it("only comes from the patient it is about", async () => {
    await book();
    const { id } = await ask();
    const { actor: otherPatient } = await createTestPatient("other-patient");
    for (const actor of [otherPatient, doctor.actor]) {
      const approval = { consentId: id, scopes: ["LABS" as const] };
      await expect(
        approveConsent(actor, { ...approval, durationDays: 1 }),
      ).rejects.toMatchObject(NOT_FOUND);
      await expect(rejectConsent(actor, id)).rejects.toMatchObject(NOT_FOUND);
    }
    await approveConsent(patient.actor, {
      consentId: id,
      scopes: ["LABS"],
      durationDays: 1,
    });
    await expect(revokeConsent(otherPatient, id)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("counts once", async () => {
    await book();
    const { id } = await ask();
    const yes = {
      consentId: id,
      scopes: ["LABS" as const],
      durationDays: 1 as const,
    };
    const results = await Promise.allSettled([
      approveConsent(patient.actor, yes),
      rejectConsent(patient.actor, id),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );

    await db.consent.update({ where: { id }, data: { status: "REVOKED" } });
    await expect(approveConsent(patient.actor, yes)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(revokeConsent(patient.actor, id)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("changes nothing when the log can't be written (DATA-18)", async () => {
    await book();
    const { id } = await ask();
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(
      approveConsent(patient.actor, {
        consentId: id,
        scopes: ["LABS"],
        durationDays: 1,
      }),
    ).rejects.toThrow("failed");
    expect(await db.consent.findUnique({ where: { id } })).toMatchObject({
      status: "REQUESTED",
      expiresAt: null,
    });
  });
});
