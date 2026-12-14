import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { minutesAfter, toCairo } from "~/lib/time";
import { db } from "~/server/db";
import { writeAudit } from "~/server/lib/audit";
import {
  countOpenIncidents,
  listAuditLog,
  listIncidents,
  reviewIncident,
} from "~/server/services/admin-audit";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();

let admin: Parameters<typeof reviewIncident>[0];
let doctorId: string;
let patientId: string;
const MRN = "MRN-2026-000123";

beforeEach(async () => {
  const create = (name: string, role: "ADMIN" | "DOCTOR" | "PATIENT") =>
    db.user.create({
      data: {
        name,
        role,
        email: `${name.toLowerCase()}@example.test`,
        status: "APPROVED",
      },
    });
  const { id } = await create("Boss", "ADMIN");
  admin = { actorUserId: id, actorRole: "ADMIN", ip: null, userAgent: null };
  doctorId = (await create("Sherif", "DOCTOR")).id;
  const salma = await create("Salma", "PATIENT");
  const patient = await db.patient.create({
    data: {
      mrn: MRN,
      fullName: "Salma",
      dateOfBirth: new Date("1990-01-01"),
      sex: "FEMALE",
      userId: salma.id,
      createdById: salma.id,
    },
  });
  patientId = patient.id;
});

const asDoctor = () =>
  ({
    actorUserId: doctorId,
    actorRole: "DOCTOR",
    ip: "203.0.113.7",
    userAgent: null,
  }) as const;

describe("the audit log", () => {
  beforeEach(async () => {
    await writeAudit({
      ...asDoctor(),
      action: "RECORD_VIEWED",
      patientId,
      resourceType: "medical_record",
      metadata: { allowed: false },
    });
    await writeAudit({
      ...asDoctor(),
      action: "CONSENT_REQUESTED",
      patientId,
      resourceType: "consent",
    });
    await writeAudit({
      ...admin,
      action: "ROLE_CHANGED",
      resourceType: "user",
    });
  });

  const find = async (changes: object) =>
    (await listAuditLog({ group: "ALL", limit: 25, ...changes })).items.map(
      ({ action }) => action,
    );

  it("shows who did what, and the patient only as a number", async () => {
    const { items } = await listAuditLog({ group: "ALL", limit: 25 });
    expect(items).toMatchObject([
      { action: "ROLE_CHANGED", actorName: "Boss", mrn: null },
      { action: "CONSENT_REQUESTED", actorName: "Sherif", mrn: MRN },
      {
        action: "RECORD_VIEWED",
        mrn: MRN,
        wasRefused: true,
        ip: "203.0.113.7",
      },
    ]);
    expect(JSON.stringify(items)).not.toContain("Salma");
  });

  it("tells an account that is gone from nobody being signed in", async () => {
    const log = {
      ip: null,
      userAgent: null,
      action: "LOGIN_FAILED",
      resourceType: "session",
    } as const;
    await writeAudit({ ...log, actorUserId: null, actorRole: null });
    await writeAudit({
      ...log,
      actorUserId: randomUUID(),
      actorRole: "PATIENT",
    });
    const { items } = await listAuditLog({ group: "SIGN_IN", limit: 25 });
    expect(items).toMatchObject([
      { actorName: null, wasSignedIn: true },
      { actorName: null, wasSignedIn: false },
    ]);
  });

  it("can be filtered by person, patient, kind and day", async () => {
    expect(await find({ search: "Boss@example.test" })).toEqual([
      "ROLE_CHANGED",
    ]);
    for (const search of [MRN.toLowerCase(), patientId, "salma@example.test"])
      expect(await find({ search })).toHaveLength(2);
    expect(await find({ search: randomUUID() })).toEqual([]);
    expect(await find({ group: "CONSENT" })).toEqual(["CONSENT_REQUESTED"]);
    expect(await find({ action: "RECORD_VIEWED" })).toEqual(["RECORD_VIEWED"]);
    const { date } = toCairo(new Date());
    expect(await find({ from: date, to: date })).toHaveLength(3);
    expect(await find({ to: "2026-01-01" })).toEqual([]);
  });

  it("goes page by page without skipping or repeating", async () => {
    const seen = [];
    let cursor: string | null | undefined;
    do {
      const page = await listAuditLog({ group: "ALL", limit: 1, cursor });
      seen.push(...page.items.map(({ action }) => action));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual([
      "ROLE_CHANGED",
      "CONSENT_REQUESTED",
      "RECORD_VIEWED",
    ]);
  });
});

describe("an opened emergency card", () => {
  it("waits for a review, which only happens once", async () => {
    const startedAt = new Date();
    const { id: incidentId } = await db.breakGlassAccess.create({
      data: {
        patientId,
        accessorUserId: doctorId,
        method: "QR",
        reason: "Unconscious in the ER",
        startedAt,
        expiresAt: minutesAfter(startedAt, 60),
      },
    });
    const open = { isOpen: true, limit: 20 };
    expect(await countOpenIncidents()).toBe(1);
    expect((await listIncidents(open)).items).toMatchObject([
      { id: incidentId, name: "Sherif", mrn: MRN },
    ]);

    const review = {
      incidentId,
      verdict: "JUSTIFIED",
      note: "The hospital confirmed it",
    } as const;
    await reviewIncident(admin, review);
    await expect(
      reviewIncident(admin, { ...review, verdict: "UNJUSTIFIED" }),
    ).rejects.toMatchObject({ message: "ALREADY_REVIEWED" });
    await expect(
      reviewIncident(admin, { ...review, incidentId: randomUUID() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(await countOpenIncidents()).toBe(0);
    expect((await listIncidents(open)).items).toEqual([]);
    expect(
      (await listIncidents({ ...open, isOpen: false })).items,
    ).toMatchObject([
      {
        reviewStatus: "JUSTIFIED",
        reviewNotes: review.note,
        reviewedByName: "Boss",
      },
    ]);
    expect(
      await db.auditLog.findMany({ select: { action: true, patientId: true } }),
    ).toEqual([{ action: "BREAK_GLASS_REVIEWED", patientId }]);
  });
});
