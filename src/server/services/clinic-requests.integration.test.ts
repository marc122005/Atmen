import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import { createCaller } from "~/server/api/root";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { book, bookAtDesk } from "~/server/services/booking";
import { whoAnswers } from "~/server/services/booking-answers";
import {
  getClinicDay,
  listClinicRequests,
} from "~/server/services/clinic-calendar";
import {
  type ClinicContext,
  getClinicSettings,
  setClinicAutoConfirm,
} from "~/server/services/clinic-settings";
import { setAutoConfirm } from "~/server/services/doctor-profile";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import { listNotifications } from "~/server/services/notifications";
import {
  acceptClinicRequest,
  acceptProposal,
  acceptRequest,
  cancelAllVisits,
  cancelClinicVisit,
  cancelVisit,
  declineClinicRequest,
  declineRequest,
  listDoctorVisits,
  listPatientVisits,
  listRequests,
  moveClinicVisit,
  moveUpRequest,
  proposeClinicTime,
  proposeTime,
  rescheduleVisit,
} from "~/server/services/visits";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { ClinicMemberRole } from "../../../generated/prisma/enums";

setupTestDatabase();

const CHANGED = { code: "CONFLICT", message: "VISIT_CHANGED" };
const TAKEN = { code: "CONFLICT", message: "SLOT_TAKEN" };
const NOT_FOUND = { code: "NOT_FOUND" };

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
/** The doctor owns this one, as their private clinic (docs/decisions.md #2). */
let own: Clinic;
/** Here they only work. */
let work: Clinic;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
/** At the desk of `work`. */
let staffId: string;
let date: string;

const contextOf = ({ clinicId, ownerId }: Clinic): ClinicContext => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER",
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});
const join = (
  { clinicId }: Clinic,
  userId: string,
  memberRole: ClinicMemberRole,
  status: "ACTIVE" | "REMOVED" = "ACTIVE",
) => db.clinicMember.create({ data: { clinicId, userId, memberRole, status } });
const createStaff = async (
  clinic: Clinic,
  name: string,
  status?: "ACTIVE" | "REMOVED",
) => {
  const { id } = await db.user.create({
    data: {
      name,
      email: `${name}@example.test`,
      emailVerified: true,
      role: "CLINIC_STAFF",
      status: "APPROVED",
    },
  });
  await join(clinic, id, "STAFF", status);
  return id;
};

beforeEach(async () => {
  ({ date } = toCairo(daysAfter(new Date(), 3)));
  own = await createTestClinic("own");
  work = await createTestClinic("work");
  doctor = await createTestDoctor("doctor");
  patient = await createTestPatient("patient");
  await join(own, doctor.userId, "OWNER");
  await join(work, doctor.userId, "DOCTOR");
  staffId = await createStaff(work, "desk");
  // Mornings in their own clinic, evenings in the other one.
  await setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes: 0,
    hours: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [
      {
        weekday,
        startTime: "09:00",
        endTime: "11:00",
        branchId: own.branchId,
      },
      {
        weekday,
        startTime: "17:00",
        endTime: "19:00",
        branchId: work.branchId,
      },
    ]),
  });
});

const at = (time: string) => fromCairoLocal(date, time);
const bookAt = (time: string, clinic = work) =>
  book(patient.actor, {
    doctorId: doctor.doctorId,
    startsAt: at(time),
    visitType: "IN_CLINIC",
    branchId: clinic.branchId,
    reason: "Cough",
    idempotencyKey: randomUUID(),
  });
const getVisit = (id: string) =>
  db.appointment.findUniqueOrThrow({ where: { id } });
/** What the screen sends: the visit as it is now. */
const seen = async (id: string) => ({
  appointmentId: id,
  version: (await getVisit(id)).updatedAt,
});
/** What someone was told, in order. */
const getEvents = async (userId: string) =>
  (
    await db.notification.findMany({
      where: { userId },
      orderBy: { id: "asc" },
    })
  ).map(({ data }) => (data as { event: string }).event);
const getDoctorVisits = () =>
  listDoctorVisits(doctor.actor, { from: date, days: 1 });
const upcoming = { when: "upcoming", limit: 20 } as const;

describe("who answers a booking request", () => {
  it("is the doctor without a clinic or in their own one, and else the clinic", async () => {
    const { doctorId } = doctor;
    const ask = (clinicId: string | null) =>
      whoAnswers(db, { doctorId, clinicId });
    expect(await ask(null)).toBe("DOCTOR");
    expect(await ask(own.clinicId)).toBe("DOCTOR");
    expect(await ask(work.clinicId)).toBe("CLINIC");
    // Someone who isn't the owner any more doesn't answer for themselves.
    await db.clinicMember.updateMany({
      where: { clinicId: own.clinicId, userId: doctor.userId },
      data: { status: "REMOVED" },
    });
    expect(await ask(own.clinicId)).toBe("CLINIC");
  });

  it("splits the requests of a doctor who owns one clinic and works in another", async () => {
    const mine = await bookAt("09:00", own);
    const theirs = await bookAt("17:00", work);
    expect(await listRequests(doctor.actor)).toMatchObject({
      total: 1,
      items: [{ id: mine.id }],
    });
    expect((await getDoctorVisits()).map(({ id }) => id)).toEqual([mine.id]);
    expect(await listClinicRequests(contextOf(work))).toMatchObject({
      total: 1,
      items: [{ id: theirs.id, patientName: "patient", branchName: "work" }],
    });
    expect(await listClinicRequests(contextOf(own))).toEqual({
      total: 0,
      items: [],
    });
    expect(await getEvents(doctor.userId)).toEqual(["visit.requested"]);
    // Their own clinic's team has nothing to do with it.
    expect(await getEvents(own.ownerId)).toEqual([]);
    for (const userId of [work.ownerId, staffId])
      expect(await getEvents(userId)).toEqual(["clinicVisit.requested"]);
  });

  it("marks in the calendar what the clinic answers", async () => {
    await bookAt("09:00", own);
    await bookAt("17:00", work);
    const getDay = async (clinic: Clinic) =>
      (
        await getClinicDay(contextOf(clinic), {
          branchId: clinic.branchId,
          date,
        })
      ).flatMap(({ visits }) => visits);
    expect(await getDay(own)).toMatchObject([{ isForClinic: false }]);
    expect(await getDay(work)).toMatchObject([{ isForClinic: true }]);
  });
});

describe("a request to a clinic", () => {
  it("tells only the active owner and staff, without who or why (PRIV-04)", async () => {
    const goneId = await createStaff(work, "gone", "REMOVED");
    const colleague = await createTestDoctor("colleague");
    await join(work, colleague.userId, "DOCTOR");
    await bookAt("17:00");
    for (const userId of [goneId, colleague.userId, doctor.userId])
      expect(await getEvents(userId)).toEqual([]);
    const { items } = await listNotifications(staffId, { limit: 20 });
    expect(items).toMatchObject([{ link: "/clinic/requests" }]);
    expect(JSON.stringify(items)).not.toMatch(/patient"|Cough/);
    // The clinic doesn't see the reason in the list either (AUTHZ-07).
    expect(
      JSON.stringify(await listClinicRequests(contextOf(work))),
    ).not.toContain("Cough");
  });

  it("is confirmed at once only when the clinic wants that", async () => {
    // What the doctor chose is for their own clinic.
    await setAutoConfirm(doctor.actor, true);
    expect((await bookAt("17:00")).status).toBe("REQUESTED");
    expect((await bookAt("09:00", own)).status).toBe("CONFIRMED");
    await setAutoConfirm(doctor.actor, false);
    await db.notification.deleteMany();

    await setClinicAutoConfirm(contextOf(work), true);
    const { id, status } = await bookAt("17:30");
    expect(status).toBe("CONFIRMED");
    expect((await getDoctorVisits()).map((visit) => visit.id)).toContain(id);
    expect(await getEvents(doctor.userId)).toEqual(["visit.booked"]);
    for (const userId of [work.ownerId, staffId])
      expect(await getEvents(userId)).toEqual(["clinicVisit.booked"]);
    // It says nothing about a clinic whose owner is the doctor.
    await setClinicAutoConfirm(contextOf(own), true);
    expect((await bookAt("09:30", own)).status).toBe("REQUESTED");
  });

  it("is not how the desk books", async () => {
    const { id, status } = await bookAtDesk(contextOf(work), {
      clinicPatientId: work.clinicPatientId,
      doctorId: doctor.doctorId,
      branchId: work.branchId,
      startsAt: at("17:00"),
      idempotencyKey: randomUUID(),
    });
    expect(status).toBe("CONFIRMED");
    expect(await getVisit(id)).toMatchObject({ source: "CLINIC_DESK" });
    expect(await getEvents(doctor.userId)).toEqual(["visit.booked"]);
    for (const userId of [work.ownerId, staffId])
      expect(await getEvents(userId)).toEqual([]);
  });
});

describe("a clinic answering", () => {
  it("accepts, and then the doctor sees the visit", async () => {
    const { id } = await bookAt("17:00");
    expect(await getDoctorVisits()).toEqual([]);
    const { items } = await listClinicRequests(contextOf(work));
    const { version } = items[0]!;
    await acceptClinicRequest(contextOf(work), { appointmentId: id, version });
    expect(
      (await listPatientVisits(patient.actor, upcoming)).items,
    ).toMatchObject([{ id, status: "CONFIRMED" }]);
    expect(await getDoctorVisits()).toMatchObject([
      { id, status: "CONFIRMED" },
    ]);
    expect(await getEvents(patient.userId)).toEqual(["visit.confirmed"]);
    expect(await getEvents(doctor.userId)).toEqual(["visit.booked"]);
    expect((await listClinicRequests(contextOf(work))).total).toBe(0);
    // Someone else at the desk who still has the old screen.
    await expect(
      declineClinicRequest(contextOf(work), {
        appointmentId: id,
        version,
        reason: "Full",
      }),
    ).rejects.toMatchObject(CHANGED);
  });

  it("declines with a reason, and the doctor never hears of it", async () => {
    const { id } = await bookAt("17:00");
    await declineClinicRequest(contextOf(work), {
      ...(await seen(id)),
      reason: "The doctor is away",
    });
    expect(await getVisit(id)).toMatchObject({
      status: "DECLINED",
      cancelReason: "The doctor is away",
      cancelledById: work.ownerId,
    });
    expect(await getEvents(patient.userId)).toEqual(["visit.declined"]);
    expect(await getEvents(doctor.userId)).toEqual([]);
    // The time is free again (TIME-03).
    await bookAt("17:00");
  });

  it("suggests another time, and hears that the patient took it", async () => {
    const { id } = await bookAt("17:00");
    await expect(
      proposeClinicTime(contextOf(work), {
        ...(await seen(id)),
        startsAt: at("12:00"),
      }),
    ).rejects.toMatchObject(TAKEN);
    await proposeClinicTime(contextOf(work), {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    expect(await getVisit(id)).toMatchObject({
      status: "REQUESTED",
      startsAt: at("17:00"),
    });
    await acceptProposal(patient.actor, await seen(id));
    expect(await getVisit(id)).toMatchObject({
      status: "CONFIRMED",
      startsAt: at("18:00"),
    });
    expect(await getEvents(patient.userId)).toEqual(["visit.proposed"]);
    for (const userId of [work.ownerId, staffId])
      expect(await getEvents(userId)).toEqual([
        "clinicVisit.requested",
        "clinicVisit.moved",
      ]);
    expect(await getEvents(doctor.userId)).toEqual([]);
  });

  it("can't be done by the doctor", async () => {
    const { id } = await bookAt("18:00");
    const visit = await seen(id);
    const earlier = { ...visit, startsAt: at("17:00") };
    for (const attempt of [
      () => acceptRequest(doctor.actor, visit),
      () => declineRequest(doctor.actor, { ...visit, reason: "No" }),
      () => proposeTime(doctor.actor, earlier),
      () => moveUpRequest(doctor.actor, earlier),
    ])
      await expect(attempt()).rejects.toMatchObject(NOT_FOUND);
    // Also not once the clinic has confirmed it.
    await acceptClinicRequest(contextOf(work), visit);
    await expect(
      declineRequest(doctor.actor, { ...(await seen(id)), reason: "No" }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await getVisit(id)).toMatchObject({ status: "CONFIRMED" });
  });

  it("can't answer for a doctor who owns it, and not for another clinic", async () => {
    const mine = await seen((await bookAt("09:00", own)).id);
    const theirs = await seen((await bookAt("17:00", work)).id);
    for (const visit of [mine, theirs])
      for (const attempt of [
        () => acceptClinicRequest(contextOf(own), visit),
        () => declineClinicRequest(contextOf(own), { ...visit, reason: "No" }),
        () =>
          proposeClinicTime(contextOf(own), {
            ...visit,
            startsAt: at("18:00"),
          }),
      ])
        await expect(attempt()).rejects.toMatchObject(NOT_FOUND);
    await acceptRequest(doctor.actor, mine);
    expect(await getVisit(mine.appointmentId)).toMatchObject({
      status: "CONFIRMED",
    });
    expect(await getVisit(theirs.appointmentId)).toMatchObject({
      status: "REQUESTED",
    });
  });
});

describe("changing a visit that a clinic answers", () => {
  it("tells the doctor of a cancellation only when they had the visit", async () => {
    const first = await bookAt("17:00");
    await cancelVisit(patient.actor, await seen(first.id));
    expect(await getEvents(doctor.userId)).toEqual([]);
    const second = await bookAt("17:30");
    await acceptClinicRequest(contextOf(work), await seen(second.id));
    await cancelVisit(patient.actor, await seen(second.id));
    expect(await getEvents(doctor.userId)).toEqual([
      "visit.booked",
      "visit.cancelled",
    ]);
    expect(await getEvents(staffId)).toEqual([
      "clinicVisit.requested",
      "clinicVisit.cancelled",
      "clinicVisit.requested",
      "clinicVisit.cancelled",
    ]);
  });

  it("does the same when a patient closes their account", async () => {
    await bookAt("17:00");
    const confirmed = await bookAt("17:30");
    await acceptClinicRequest(contextOf(work), await seen(confirmed.id));
    await db.notification.deleteMany();
    await db.$transaction((tx) => cancelAllVisits(tx, patient.actor));
    expect(await getEvents(doctor.userId)).toEqual(["visit.cancelled"]);
    expect(await getEvents(staffId)).toEqual([
      "clinicVisit.cancelled",
      "clinicVisit.cancelled",
    ]);
  });

  it("asks the clinic again for another time, unless that is automatic", async () => {
    const { id } = await bookAt("17:00");
    await acceptClinicRequest(contextOf(work), await seen(id));
    await db.notification.deleteMany();
    // What the doctor chose doesn't count here.
    await setAutoConfirm(doctor.actor, true);
    const moveTo = async (time: string) =>
      rescheduleVisit(patient.actor, {
        ...(await seen(id)),
        startsAt: at(time),
      });
    await moveTo("17:30");
    expect(await getVisit(id)).toMatchObject({ status: "REQUESTED" });
    expect(await getDoctorVisits()).toEqual([]);
    expect(await getEvents(staffId)).toEqual(["clinicVisit.requested"]);
    // The doctor is told about the time that is free now, not about the new one.
    const alerts = await db.notification.findMany({
      where: { userId: doctor.userId },
    });
    expect(alerts).toMatchObject([{ data: { event: "visit.cancelled" } }]);
    expect(alerts[0]!.body).toMatch(/5:00|05:00/);

    await setClinicAutoConfirm(contextOf(work), true);
    await moveTo("18:00");
    await moveTo("18:30");
    expect(await getVisit(id)).toMatchObject({ status: "CONFIRMED" });
    expect((await getEvents(doctor.userId)).slice(1)).toEqual([
      "visit.booked",
      "visit.moved",
    ]);
    expect((await getEvents(staffId)).slice(1)).toEqual([
      "clinicVisit.moved",
      "clinicVisit.moved",
    ]);
  });

  it("keeps a request from the doctor when the clinic moves or cancels it", async () => {
    const { id } = await bookAt("17:00");
    await moveClinicVisit(contextOf(work), {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    await cancelClinicVisit(contextOf(work), await seen(id));
    expect(await getEvents(doctor.userId)).toEqual([]);
    expect(await getEvents(patient.userId)).toEqual([
      "visit.clinicMoved",
      "visit.clinicCancelled",
    ]);
    // A request to the doctor is still theirs.
    const mine = await bookAt("09:00", own);
    await cancelClinicVisit(contextOf(own), await seen(mine.id));
    expect(await getEvents(doctor.userId)).toEqual([
      "visit.requested",
      "visit.cancelled",
    ]);
  });
});

describe("the procedures of the clinic", () => {
  const callAs = async (userId: string) =>
    createCaller({
      db,
      headers: new Headers(),
      session: {
        user: await db.user.findUniqueOrThrow({ where: { id: userId } }),
        session: { userId, activeClinicId: work.clinicId },
      },
    } as unknown as Parameters<typeof createCaller>[0]);
  const FORBIDDEN = { code: "FORBIDDEN" };

  it("let its staff answer, but not its doctors", async () => {
    const { id } = await bookAt("17:00");
    const visit = await seen(id);
    const asDoctor = (await callAs(doctor.userId)).clinicCalendar;
    for (const attempt of [
      () => asDoctor.requests(),
      () => asDoctor.accept(visit),
      () => asDoctor.decline({ ...visit, reason: "No" }),
      () => asDoctor.propose({ ...visit, startsAt: at("18:00") }),
    ])
      await expect(attempt()).rejects.toMatchObject(FORBIDDEN);
    const asStaff = (await callAs(staffId)).clinicCalendar;
    expect((await asStaff.requests()).total).toBe(1);
    await asStaff.accept(visit);
    expect(await getVisit(id)).toMatchObject({ status: "CONFIRMED" });
  });

  it("let only the owner choose automatic bookings, in the audit log", async () => {
    await expect(
      (await callAs(staffId)).clinic.setAutoConfirm({ isOn: true }),
    ).rejects.toMatchObject(FORBIDDEN);
    expect(await db.auditLog.count()).toBe(0);
    await (await callAs(work.ownerId)).clinic.setAutoConfirm({ isOn: true });
    expect(await getClinicSettings(contextOf(work))).toMatchObject({
      autoConfirmBookings: true,
    });
    expect(await getClinicSettings(contextOf(own))).toMatchObject({
      autoConfirmBookings: false,
    });
    expect(await db.auditLog.findMany()).toMatchObject([
      {
        action: "SETTINGS_CHANGED",
        actorUserId: work.ownerId,
        resourceType: "clinic",
        resourceId: work.clinicId,
      },
    ]);
  });
});
