import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

import { approveConsent, requestAccess, revokeConsent } from "./consent";
import { setNotificationPreference } from "./notification-preferences";
import {
  countUnread,
  listNotifications,
  markRead,
  notify,
} from "./notifications";

setupTestDatabase();

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
beforeEach(async () => {
  patient = await createTestPatient("Salma");
  doctor = await createTestDoctor("Tarek");
});

const list = async (userId: string) =>
  (await listNotifications(userId, { limit: 20 })).items;

describe("telling someone", () => {
  it("is in their language, with a page to go to", async () => {
    for (const locale of ["en", "ar"] as const) {
      await db.user.update({
        where: { id: patient.userId },
        data: { locale },
      });
      await notify(db, {
        userId: patient.userId,
        event: "visit.confirmed",
        values: { when: new Date("2026-12-14T15:30:00Z") },
      });
    }
    const [arabic, english] = await list(patient.userId);
    expect(english).toMatchObject({
      title: "Your visit is confirmed",
      body: expect.stringMatching(/14 Dec.* 5:30/) as string,
      link: "/patient/visits",
      isRead: false,
    });
    expect(arabic!.title).toMatch(/[؀-ۿ]/);
  });

  it("stops what they turned off, and never an alert about emergency access (JOB-06)", async () => {
    await db.notificationPreference.createMany({
      data: (["CONSENT", "BREAK_GLASS"] as const).map((type) => ({
        userId: patient.userId,
        type,
        channel: "IN_APP",
        enabled: false,
      })),
    });
    const values = { name: "Tarek", minutes: 60 };
    for (const event of ["access.requested", "breakGlass.patient"] as const)
      await notify(db, { userId: patient.userId, event, values });
    expect(await list(patient.userId)).toMatchObject([
      { link: "/patient/access" },
    ]);
    expect(await countUnread(patient.userId)).toBe(1);
  });
});

describe("access to a file", () => {
  it("tells the patient who asks, and the doctor what was answered", async () => {
    await db.user.updateMany({ data: { locale: "en" } });
    await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        patientId: patient.patientId,
        bookedById: patient.userId,
        visitType: "TELEHEALTH",
        source: "PATIENT_APP",
        status: "CONFIRMED",
        startsAt: new Date("2026-09-21T10:00:00Z"),
        endsAt: new Date("2026-09-21T10:30:00Z"),
      },
    });
    const { id: consentId } = await requestAccess(doctor.actor, {
      patientId: patient.patientId,
      scopes: ["MENTAL_HEALTH"],
      purpose: "Depression follow-up",
      durationDays: 7,
    });
    await approveConsent(patient.actor, {
      consentId,
      scopes: ["MENTAL_HEALTH"],
      durationDays: 7,
    });
    await revokeConsent(patient.actor, consentId);

    const [asked] = await list(patient.userId);
    expect(asked).toMatchObject({ link: "/patient/access" });
    expect(asked!.body).toContain("Dr. Tarek");
    const told = await list(doctor.userId);
    expect(told.map(({ title }) => title)).toEqual([
      "A patient turned off your access",
      "A patient shares records with you",
    ]);
    // Neither what it is about, nor which patient (PRIV-04).
    expect(JSON.stringify([asked, told])).not.toMatch(
      /Depression|mental|Salma/i,
    );
  });

  it("says nothing to the doctor about what they turned off", async () => {
    await setNotificationPreference(doctor.userId, {
      type: "CONSENT",
      enabled: false,
    });
    await notify(db, { userId: doctor.userId, event: "access.revoked" });
    expect(await db.notification.count()).toBe(0);
  });
});

describe("reading", () => {
  beforeEach(async () => {
    for (const userId of [patient.userId, patient.userId, doctor.userId])
      await notify(db, { userId, event: "access.revoked" });
    // An email isn't in the app.
    await db.notification.create({
      data: {
        userId: patient.userId,
        type: "BREAK_GLASS",
        channel: "EMAIL",
        title: "",
        body: "",
      },
    });
  });

  it("marks one as read, then all, and only their own", async () => {
    const [newest, oldest] = await list(patient.userId);
    const { userId } = patient;
    expect(await countUnread(userId)).toBe(2);

    await markRead(doctor.userId, { notificationId: newest!.id });
    expect(await countUnread(userId)).toBe(2);
    await markRead(userId, { notificationId: newest!.id });
    expect(await list(userId)).toMatchObject([
      { id: newest!.id, isRead: true },
      { id: oldest!.id, isRead: false },
    ]);

    await markRead(userId, {});
    expect(await countUnread(userId)).toBe(0);
    expect(await countUnread(doctor.userId)).toBe(1);
  });

  it("comes in pages, and has no page to go to for an old one", async () => {
    await db.notification.updateMany({ data: { data: {} } });
    const first = await listNotifications(patient.userId, { limit: 1 });
    const second = await listNotifications(patient.userId, {
      limit: 1,
      cursor: first.nextCursor,
    });
    expect(first.items[0]!.id).not.toBe(second.items[0]!.id);
    expect(second).toMatchObject({
      items: [{ link: null }],
      nextCursor: null,
    });
  });
});
