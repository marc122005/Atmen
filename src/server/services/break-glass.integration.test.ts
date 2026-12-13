import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { decrypt } from "~/server/lib/encryption";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import { RecordScope } from "../../../generated/prisma/enums";

import { listAccessLog } from "./access";
import { findCard, openCard, viewCard } from "./break-glass";
import { assertConsent } from "./consent";
import { saveOwnCard } from "./emergency-card";

const { tasks, sendEmail } = vi.hoisted(() => ({
  tasks: [] as (() => Promise<void>)[],
  sendEmail: vi.fn<(email: object) => Promise<void>>(),
}));
// What runs after the answer: the email.
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => tasks.push(task),
}));
vi.mock("~/server/lib/email", () => ({ sendEmail }));

setupTestDatabase();
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const NOT_FOUND = { code: "NOT_FOUND" };
const HOUR_MS = 60 * 60_000;
const reason = "Unconscious after an accident";

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let token: string;
beforeEach(async () => {
  tasks.length = 0;
  sendEmail.mockReset().mockResolvedValue();
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
  await saveOwnCard(patient.actor, {
    bloodType: "O_POS",
    resuscitationStatus: "FULL_CODE",
    organDonor: null,
    conditions: "High cholesterol",
    contacts: [
      { name: "Ahmed", relationship: "Husband", phone: "+201002219044" },
    ],
  });
  const { qrTokenEnc } = await db.emergencyProfile.findFirstOrThrow();
  token = decrypt(qrTokenEnc);
});

const open = () => openCard(doctor.actor, { token, reason });
const runTasks = () => Promise.all(tasks.map((task) => task()));
const getLog = () =>
  db.auditLog.findMany({
    where: { resourceType: "break_glass_access" },
    orderBy: { createdAt: "asc" },
    select: {
      action: true,
      patientId: true,
      actorUserId: true,
      metadata: true,
    },
  });

describe("opening an emergency card", () => {
  it("shows the card for 60 minutes and waits for a review", async () => {
    const { accessId, card } = await open();
    expect(card).toMatchObject({
      name: "patient",
      profile: { bloodType: "O_POS", conditions: "High cholesterol" },
      contacts: [{ name: "Ahmed", phone: "+201002219044" }],
    });
    const access = await db.breakGlassAccess.findUniqueOrThrow({
      where: { id: accessId },
    });
    expect(access).toMatchObject({
      patientId: patient.patientId,
      accessorUserId: doctor.userId,
      method: "QR",
      reason,
      reviewStatus: "PENDING_REVIEW",
      ip: "203.0.113.7",
    });
    expect(access.expiresAt.getTime() - access.startedAt.getTime()).toBe(
      HOUR_MS,
    );
  });

  it("only has what is on the card, and never its code", async () => {
    const { card } = await open();
    expect(Object.keys(card).sort()).toEqual([
      "allergies",
      "contacts",
      "dateOfBirth",
      "expiresAt",
      "medicines",
      "msLeft",
      "name",
      "profile",
    ]);
    expect(JSON.stringify(card)).not.toContain(token);
  });

  it("refuses after 60 minutes, until there is a new reason", async () => {
    const { accessId } = await open();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + HOUR_MS - 5_000 });
    await viewCard(doctor.actor, accessId);
    vi.setSystemTime(Date.now() + 5_001);
    await expect(viewCard(doctor.actor, accessId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(await findCard(doctor.userId, token)).toEqual({ accessId: null });
    expect((await getLog()).at(-1)).toMatchObject({
      action: "RECORD_VIEWED",
      metadata: { allowed: false },
    });
    expect((await open()).accessId).not.toBe(accessId);
  });

  it("never opens the rest of the file", async () => {
    await open();
    for (const scope of Object.values(RecordScope))
      await expect(
        assertConsent({
          actor: doctor.actor,
          patientId: patient.patientId,
          scope,
        }),
      ).rejects.toMatchObject(NOT_FOUND);
  });

  it("is only for approved doctors, and only with a real code", async () => {
    await expect(
      openCard(patient.actor, { token, reason }),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      openCard(doctor.actor, { token: "wrong", reason }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await findCard(doctor.userId, "wrong")).toBeNull();

    const { accessId } = await open();
    await db.doctor.update({
      where: { id: doctor.doctorId },
      data: { verificationStatus: "PENDING" },
    });
    await expect(open()).rejects.toMatchObject(NOT_FOUND);
    await expect(viewCard(doctor.actor, accessId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(await findCard(doctor.userId, token)).toBeNull();
    expect(await db.breakGlassAccess.count()).toBe(1);
  });

  it("is only for the doctor who gave the reason", async () => {
    const { accessId } = await open();
    const other = await createTestDoctor("other");
    await expect(viewCard(other.actor, accessId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(await findCard(other.userId, token)).toEqual({ accessId: null });
  });

  it("counts once when the button is pressed twice", async () => {
    const [first, second] = await Promise.all([open(), open()]);
    expect(first.accessId).toBe(second.accessId);
    expect(await db.breakGlassAccess.count()).toBe(1);
    expect(tasks).toHaveLength(1);
  });
});

describe("the traces it leaves", () => {
  it("logs every view, and the patient can read who it was", async () => {
    const { accessId } = await open();
    await viewCard(doctor.actor, accessId);
    const entry = {
      patientId: patient.patientId,
      actorUserId: doctor.userId,
      metadata: { allowed: true },
    };
    expect(await getLog()).toEqual([
      { ...entry, action: "BREAK_GLASS_OPENED" },
      { ...entry, action: "RECORD_VIEWED" },
    ]);
    const { items } = await listAccessLog(patient.actor, { limit: 10 });
    expect(items).toMatchObject([
      { action: "RECORD_VIEWED", isEmergencyCard: true, doctorName: "doctor" },
      { action: "BREAK_GLASS_OPENED", doctorName: "doctor" },
    ]);
  });

  it("shows nothing and saves nothing when the log doesn't work", async () => {
    vi.spyOn(audit, "writeAudit").mockRejectedValue(new Error("down"));
    await expect(open()).rejects.toThrow("down");
    expect(await db.breakGlassAccess.count()).toBe(0);
    expect(await db.notification.count()).toBe(0);
    expect(tasks).toHaveLength(0);
  });

  it("tells the patient in the app and by email, and every admin", async () => {
    const admin = await db.user.create({
      data: {
        name: "Admin",
        email: "admin@example.test",
        role: "ADMIN",
        status: "APPROVED",
        locale: "en",
      },
    });
    // Even if they somehow turned it off (JOB-06).
    await db.notificationPreference.create({
      data: {
        userId: patient.userId,
        type: "BREAK_GLASS",
        channel: "EMAIL",
        enabled: false,
      },
    });
    const { accessId } = await open();
    await runTasks();

    const alerts = await db.notification.findMany({
      orderBy: [{ userId: "asc" }, { channel: "asc" }],
    });
    const all = { type: "BREAK_GLASS", status: "SENT", data: { accessId } };
    expect(alerts).toMatchObject([
      { ...all, userId: patient.userId, channel: "IN_APP" },
      { ...all, userId: patient.userId, channel: "EMAIL" },
      { ...all, userId: admin.id, channel: "IN_APP" },
    ]);
    expect(alerts[0]!.body).toContain("doctor");
    expect(sendEmail).toHaveBeenCalledExactlyOnceWith({
      to: "patient@example.test",
      locale: "ar",
      template: "breakGlass",
      link: expect.stringMatching(/\/patient\/access$/) as string,
    });
  });

  it("still opens when the email fails", async () => {
    sendEmail.mockRejectedValue(new Error("down"));
    await open();
    await runTasks();
    expect(
      await db.notification.findFirst({ where: { channel: "EMAIL" } }),
    ).toMatchObject({ status: "FAILED" });
  });

  it("works for a patient without an account", async () => {
    await db.patient.update({
      where: { id: patient.patientId },
      data: { userId: null },
    });
    await open();
    expect(await db.notification.count()).toBe(0);
    expect(tasks).toHaveLength(0);
  });
});
