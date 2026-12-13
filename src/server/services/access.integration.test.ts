import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import { writeAudit } from "~/server/lib/audit";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

import { listAccessLog, listOwnConsents } from "./access";
import {
  approveConsent,
  assertConsent,
  rejectConsent,
  requestAccess,
  revokeConsent,
} from "./consent";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };
const LABS = ["LABS" as const];

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
});

const book = (startsAt: Date, who = patient) =>
  db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId: who.patientId,
      bookedById: who.userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    },
  });

async function ask(who = patient) {
  const { id } = await requestAccess(doctor.actor, {
    patientId: who.patientId,
    scopes: ["LABS", "IMAGING"],
    purpose: "Follow-up",
    durationDays: 90,
  });
  return id;
}

const approve = (consentId: string) =>
  approveConsent(patient.actor, { consentId, scopes: LABS, durationDays: 7 });

const openLabs = (patientId = patient.patientId) =>
  assertConsent({ actor: doctor.actor, patientId, scope: "LABS" });

const getLog = async (actor = patient.actor) =>
  (await listAccessLog(actor, { limit: 50 })).items;

describe("the patient's consents", () => {
  it("shows who is asking, for what, and the next visit", async () => {
    const specialty = await db.specialty.create({
      data: { slug: "eyes", nameAr: "عيون", nameEn: "Eye care" },
    });
    await db.doctorSpecialty.create({
      data: {
        doctorId: doctor.doctorId,
        specialtyId: specialty.id,
        isPrimary: true,
      },
    });
    const now = new Date();
    const next = daysAfter(now, 3);
    await book(daysAfter(now, 9));
    await book(next);
    const id = await ask();

    expect(await listOwnConsents(patient.actor)).toEqual({
      requests: [
        {
          id,
          scopes: ["LABS", "IMAGING"],
          purpose: "Follow-up",
          requestedDurationDays: 90,
          doctor: {
            name: "doctor",
            specialty: { nameAr: "عيون", nameEn: "Eye care" },
            isVerified: true,
          },
          clinic: null,
          visit: { startsAt: next, clinic: null },
        },
      ],
      active: [],
    });

    // The badge is about now, not about when they asked.
    await db.doctor.update({
      where: { id: doctor.doctorId },
      data: { verificationStatus: "REVOKED" },
    });
    const { requests } = await listOwnConsents(patient.actor);
    expect(requests[0]?.doctor?.isVerified).toBe(false);
  });

  it("moves an answered request, and drops it once it ends", async () => {
    await book(daysAfter(new Date(), 1));
    const id = await ask();
    await approve(id);
    const { requests, active } = await listOwnConsents(patient.actor);
    expect(requests).toEqual([]);
    expect(active).toMatchObject([{ id, scopes: LABS }]);

    // Over, even if the cron has not changed its status yet (JOB-03).
    const now = new Date();
    await db.consent.update({
      where: { id },
      data: { startsAt: daysAfter(now, -8), expiresAt: daysAfter(now, -1) },
    });
    expect((await listOwnConsents(patient.actor)).active).toEqual([]);
  });

  it("only shows the patient's own", async () => {
    const other = await createTestPatient("other");
    await book(daysAfter(new Date(), 1), other);
    await ask(other);
    expect(await listOwnConsents(patient.actor)).toEqual({
      requests: [],
      active: [],
    });
    await expect(listOwnConsents(doctor.actor)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });
});

describe("the access log (AUDIT-06)", () => {
  it("has every answer and every opening, newest first", async () => {
    await book(daysAfter(new Date(), 1));
    await rejectConsent(patient.actor, await ask());
    const id = await ask();
    await approve(id);
    await openLabs();
    await revokeConsent(patient.actor, id);
    await expect(openLabs()).rejects.toMatchObject(NOT_FOUND);

    const log = await getLog();
    expect(
      log.map(({ action, isOwn, isRefused }) => [action, isOwn, isRefused]),
    ).toEqual([
      ["RECORD_VIEWED", false, true],
      ["CONSENT_REVOKED", true, false],
      ["RECORD_VIEWED", false, false],
      ["CONSENT_GRANTED", true, false],
      ["CONSENT_REQUESTED", false, false],
      ["CONSENT_REJECTED", true, false],
      ["CONSENT_REQUESTED", false, false],
    ]);
    expect(log[2]).toMatchObject({ doctorName: "doctor", scopes: LABS });
    expect(log[3]).toMatchObject({
      doctorName: null,
      scopes: LABS,
      durationDays: 7,
      grantee: { doctor: { name: "doctor" } },
    });
    // Where someone was is private to them too.
    expect(JSON.stringify(log)).not.toMatch(/203\.0\.113|Test browser/);
  });

  it("leaves out other patients, and what the patient opened", async () => {
    const other = await createTestPatient("other");
    await expect(openLabs(other.patientId)).rejects.toMatchObject(NOT_FOUND);
    const entry = {
      resourceType: "medical_record",
      patientId: patient.patientId,
    };
    await writeAudit({ ...patient.actor, ...entry, action: "RECORD_VIEWED" });
    expect(await getLog()).toEqual([]);

    await writeAudit({ ...patient.actor, ...entry, action: "RECORD_EXPORTED" });
    // Someone else is shown, but a person who is not a doctor isn't named.
    await writeAudit({ ...other.actor, ...entry, action: "RECORD_VIEWED" });
    expect(await getLog()).toMatchObject([
      { action: "RECORD_VIEWED", isOwn: false, doctorName: null },
      { action: "RECORD_EXPORTED", isOwn: true },
    ]);
    expect(await getLog(other.actor)).toHaveLength(1);
    await expect(getLog(doctor.actor)).rejects.toMatchObject(NOT_FOUND);
  });

  it("comes in pages without a gap or a repeat", async () => {
    for (let count = 0; count < 5; count++)
      await expect(openLabs()).rejects.toMatchObject(NOT_FOUND);
    const all = (await getLog()).map(({ id }) => id);
    expect(all).toHaveLength(5);

    const ids: string[] = [];
    let cursor: Date | null = null;
    do {
      const page: Awaited<ReturnType<typeof listAccessLog>> =
        await listAccessLog(patient.actor, { cursor, limit: 2 });
      ids.push(...page.items.map(({ id }) => id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(ids).toEqual(all);
  });

  it("names the clinic of a consent", async () => {
    const { clinicId, ownerId } = await createTestClinic("heart");
    const now = new Date();
    const { id } = await db.consent.create({
      data: {
        patientId: patient.patientId,
        granteeType: "CLINIC",
        granteeClinicId: clinicId,
        requestedById: ownerId,
        status: "ACTIVE",
        scopes: LABS,
        startsAt: now,
        expiresAt: daysAfter(now, 7),
      },
    });
    const grantee = {
      doctor: null,
      clinic: { nameAr: "heart", nameEn: "heart" },
    };
    expect((await listOwnConsents(patient.actor)).active).toMatchObject([
      grantee,
    ]);
    await revokeConsent(patient.actor, id);
    expect(await getLog()).toMatchObject([{ grantee }]);
  });
});
