import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { addDays, daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import { db } from "~/server/db";
import { listSlots } from "~/server/services/availability";
import { book, listBookingPeople } from "~/server/services/booking";
import { countSharing } from "~/server/services/doctor-patients";
import {
  setAutoConfirm,
  updateDoctorFees,
} from "~/server/services/doctor-profile";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import { addDependent } from "~/server/services/family";
import {
  acceptProposal,
  acceptRequest,
  cancelVisit,
  declineRequest,
  listDoctorVisits,
  listPatientVisits,
  listRequests,
  moveUpRequest,
  proposeTime,
  rescheduleVisit,
  setVisitStep,
} from "~/server/services/visits";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

const CHANGED = { code: "CONFLICT", message: "VISIT_CHANGED" };
const TAKEN = { code: "CONFLICT", message: "SLOT_TAKEN" };
const NOT_FOUND = { code: "NOT_FOUND" };

let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;
let date: string;

beforeEach(async () => {
  ({ date } = toCairo(daysAfter(new Date(), 3)));
  doctor = await createTestDoctor("doctor");
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
  await updateDoctorFees(doctor.actor, {
    inClinic: null,
    telehealth: 30_000,
    acceptsVideo: true,
  });
  await setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes: 0,
    hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "19:00",
      branchId: null,
    })),
  });
});

const at = (time: string) => fromCairoLocal(date, time);
const bookAt = (time: string, who = patient, patientId?: string) =>
  book(who.actor, {
    patientId,
    doctorId: doctor.doctorId,
    startsAt: at(time),
    visitType: "TELEHEALTH",
    branchId: null,
    idempotencyKey: randomUUID(),
  });

const getVisit = (id: string) =>
  db.appointment.findUniqueOrThrow({ where: { id } });
/** What the screen sends: the visit as it is now. */
const seen = async (id: string) => ({
  appointmentId: id,
  version: (await getVisit(id)).updatedAt,
});
const getFreeTimes = async () =>
  (await listSlots({ doctorId: doctor.doctorId, from: date, days: 1 })).map(
    ({ startsAt }) => toCairo(new Date(startsAt)).time,
  );
const upcoming = { when: "upcoming", limit: 20 } as const;
const past = { when: "past", limit: 20 } as const;
const countAlerts = (userId: string) =>
  db.notification.count({ where: { userId } });

describe("a doctor answering a request", () => {
  it("accepts, and the patient sees it", async () => {
    const { id } = await bookAt("17:00");
    const requests = await listRequests(doctor.actor);
    expect(requests).toMatchObject({
      total: 1,
      items: [{ id, patientName: "patient", urgency: null }],
    });

    const { version } = requests.items[0]!;
    await acceptRequest(doctor.actor, { appointmentId: id, version });
    const visits = await listPatientVisits(patient.actor, upcoming);
    expect(visits.items).toMatchObject([
      { id, status: "CONFIRMED", patientName: null, doctorName: "doctor" },
    ]);
    expect(await countAlerts(patient.userId)).toBe(1);
    expect((await listRequests(doctor.actor)).items).toEqual([]);
  });

  it("declines with a reason, and the time is free again (TIME-03)", async () => {
    const { id } = await bookAt("17:00");
    await declineRequest(doctor.actor, {
      ...(await seen(id)),
      reason: "Please see a skin doctor",
    });
    expect(await getVisit(id)).toMatchObject({
      status: "DECLINED",
      cancelledById: doctor.userId,
    });
    const { items } = await listPatientVisits(patient.actor, past);
    expect(items).toMatchObject([
      { id, declineReason: "Please see a skin doctor" },
    ]);
    expect(await getFreeTimes()).toContain("17:00");
    await bookAt("17:00", other);
  });

  it("suggests another time, which the patient takes", async () => {
    const { id } = await bookAt("17:00");
    await expect(
      proposeTime(doctor.actor, { ...(await seen(id)), startsAt: at("12:00") }),
    ).rejects.toMatchObject(TAKEN);
    await proposeTime(doctor.actor, {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    // Nothing moves before the patient says yes.
    expect(await getVisit(id)).toMatchObject({
      status: "REQUESTED",
      startsAt: at("17:00"),
    });
    await acceptProposal(patient.actor, await seen(id));
    expect(await getVisit(id)).toMatchObject({
      status: "CONFIRMED",
      startsAt: at("18:00"),
      endsAt: at("18:30"),
      proposedStartsAt: null,
    });
    expect(await getFreeTimes()).toEqual(["17:00", "17:30", "18:30"]);
  });

  it("can't give a suggested time that someone else booked", async () => {
    const { id } = await bookAt("17:00");
    await proposeTime(doctor.actor, {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    await bookAt("18:00", other);
    await expect(
      acceptProposal(patient.actor, await seen(id)),
    ).rejects.toMatchObject(TAKEN);
    expect(await getVisit(id)).toMatchObject({ startsAt: at("17:00") });
  });

  it("moves an urgent request up, never later", async () => {
    const { id } = await bookAt("18:00");
    await expect(
      moveUpRequest(doctor.actor, {
        ...(await seen(id)),
        startsAt: at("18:30"),
      }),
    ).rejects.toMatchObject(CHANGED);
    await moveUpRequest(doctor.actor, {
      ...(await seen(id)),
      startsAt: at("17:00"),
    });
    expect(await getVisit(id)).toMatchObject({
      status: "CONFIRMED",
      startsAt: at("17:00"),
    });
  });

  it("puts urgent requests first", async () => {
    const early = await bookAt("17:00");
    const urgent = await bookAt("18:00", other);
    await db.appointment.update({
      where: { id: urgent.id },
      data: { urgency: "URGENT" },
    });
    const { items } = await listRequests(doctor.actor);
    expect(items.map(({ id }) => id)).toEqual([urgent.id, early.id]);
  });

  it("never accepts a time they haven't seen", async () => {
    const { id } = await bookAt("17:00");
    const before = await seen(id);
    await rescheduleVisit(patient.actor, { ...before, startsAt: at("18:00") });
    await expect(acceptRequest(doctor.actor, before)).rejects.toMatchObject(
      CHANGED,
    );
    expect(await getVisit(id)).toMatchObject({ status: "REQUESTED" });
  });
});

describe("a patient changing a visit", () => {
  it("cancels, and the time is free again (TIME-03)", async () => {
    const { id } = await bookAt("17:00");
    await acceptRequest(doctor.actor, await seen(id));
    await cancelVisit(patient.actor, await seen(id));
    expect(await getVisit(id)).toMatchObject({
      status: "CANCELLED",
      cancelledById: patient.userId,
    });
    expect(await getFreeTimes()).toContain("17:00");
    await expect(
      cancelVisit(patient.actor, await seen(id)),
    ).rejects.toMatchObject(CHANGED);
    // One for the request, one for the cancellation.
    expect(await countAlerts(doctor.userId)).toBe(2);
  });

  it("asks the doctor again for another time, unless bookings are automatic", async () => {
    const { id } = await bookAt("17:00");
    await acceptRequest(doctor.actor, await seen(id));
    await rescheduleVisit(patient.actor, {
      ...(await seen(id)),
      startsAt: at("17:30"),
    });
    expect(await getVisit(id)).toMatchObject({
      status: "REQUESTED",
      startsAt: at("17:30"),
    });
    await setAutoConfirm(doctor.actor, true);
    await rescheduleVisit(patient.actor, {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    expect(await getVisit(id)).toMatchObject({ status: "CONFIRMED" });
    expect(await getFreeTimes()).toEqual(["17:00", "17:30", "18:30"]);
  });

  it("gives a time to only one of two people who move to it", async () => {
    const first = await bookAt("17:00");
    const second = await bookAt("17:30", other);
    const results = await Promise.allSettled([
      rescheduleVisit(patient.actor, {
        ...(await seen(first.id)),
        startsAt: at("18:00"),
      }),
      rescheduleVisit(other.actor, {
        ...(await seen(second.id)),
        startsAt: at("18:00"),
      }),
    ]);
    const refused = results.filter(({ status }) => status === "rejected");
    expect(refused).toMatchObject([{ reason: TAKEN }]);
  });

  it("can't change a visit that has started", async () => {
    const { id } = await bookAt("17:00");
    await db.appointment.update({
      where: { id },
      data: {
        status: "CONFIRMED",
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 60_000),
      },
    });
    await expect(
      cancelVisit(patient.actor, await seen(id)),
    ).rejects.toMatchObject(CHANGED);
  });
});

describe("the doctor's days", () => {
  /** Puts a visit on a moment, as booking only takes free times ahead. */
  const putAt = async (startsAt: Date, time = "17:00") => {
    const { id } = await bookAt(time);
    await db.appointment.update({
      where: { id },
      data: {
        status: "CONFIRMED",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      },
    });
    return id;
  };
  const step = async (
    id: string,
    status: "CHECKED_IN" | "IN_PROGRESS" | "COMPLETED" | "NO_SHOW",
  ) => setVisitStep(doctor.actor, { ...(await seen(id)), status });
  const aMomentAgo = () => new Date(Date.now() - 60_000);

  it("are days in Cairo, not in UTC (TIME-06)", async () => {
    // 11:30 PM and 12:30 AM in Cairo.
    const before = await putAt(at("23:30"), "17:00");
    const after = await putAt(fromCairoLocal(addDays(date, 1), "00:30"));
    const list = async (from: string, days: number) =>
      (await listDoctorVisits(doctor.actor, { from, days })).map(
        ({ id }) => id,
      );
    expect(await list(date, 1)).toEqual([before]);
    expect(await list(addDays(date, 1), 1)).toEqual([after]);
    expect(await list(date, 7)).toEqual([before, after]);
  });

  it("say if the patient shares records, and leave out cancelled visits", async () => {
    const shared = await bookAt("17:00");
    const gone = await bookAt("18:00", other);
    await cancelVisit(other.actor, await seen(gone.id));
    const getVisits = () =>
      listDoctorVisits(doctor.actor, { from: date, days: 1 });
    expect(await getVisits()).toMatchObject([
      { id: shared.id, patientName: "patient", sharedUntil: null },
    ]);
    const expiresAt = daysAfter(new Date(), 5);
    const consent = await db.consent.create({
      data: {
        patientId: patient.patientId,
        granteeType: "DOCTOR",
        granteeDoctorId: doctor.doctorId,
        requestedById: doctor.userId,
        status: "ACTIVE",
        scopes: ["LABS"],
        startsAt: new Date(),
        expiresAt,
      },
    });
    expect(await getVisits()).toMatchObject([{ sharedUntil: expiresAt }]);
    expect(await countSharing(doctor.actor)).toEqual({
      total: 1,
      expiringSoon: 1,
    });
    await db.consent.update({
      where: { id: consent.id },
      data: { expiresAt: new Date(Date.now() - 1000), startsAt: new Date(0) },
    });
    expect(await getVisits()).toMatchObject([{ sharedUntil: null }]);
    expect(await countSharing(doctor.actor)).toMatchObject({ total: 0 });
  });

  it("go from arriving to done", async () => {
    const id = await putAt(aMomentAgo());
    await step(id, "CHECKED_IN");
    expect((await getVisit(id)).checkedInAt).not.toBeNull();
    await expect(step(id, "COMPLETED")).rejects.toMatchObject(CHANGED);
    await step(id, "IN_PROGRESS");
    await step(id, "COMPLETED");
    await expect(step(id, "IN_PROGRESS")).rejects.toMatchObject(CHANGED);
    expect(await getVisit(id)).toMatchObject({ status: "COMPLETED" });
  });

  it("let someone who was missed arrive late", async () => {
    const id = await putAt(aMomentAgo());
    await step(id, "NO_SHOW");
    await step(id, "CHECKED_IN");
    expect(await getVisit(id)).toMatchObject({ status: "CHECKED_IN" });
  });

  it("don't begin before their day", async () => {
    const { id } = await bookAt("17:00");
    await acceptRequest(doctor.actor, await seen(id));
    for (const status of ["CHECKED_IN", "NO_SHOW"] as const)
      await expect(step(id, status)).rejects.toMatchObject({
        message: "TOO_EARLY",
      });
    const stranger = await createTestDoctor("stranger");
    await expect(
      setVisitStep(stranger.actor, {
        ...(await seen(id)),
        status: "CHECKED_IN",
      }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(
      await listDoctorVisits(stranger.actor, { from: date, days: 7 }),
    ).toEqual([]);
  });
});

describe("whose visits they are", () => {
  it("includes a child's, with their name", async () => {
    await addDependent(patient.actor, {
      name: "Child",
      dateOfBirth: "2020-01-01",
      sex: "MALE",
      relationship: "CHILD",
      bloodType: null,
    });
    const [, child] = await listBookingPeople(patient.actor);
    const { id } = await bookAt("17:00", patient, child!.patientId);
    const { items } = await listPatientVisits(patient.actor, upcoming);
    expect(items).toMatchObject([{ id, patientName: "Child" }]);
    // The child has no account, so the one who booked hears about it.
    await acceptRequest(doctor.actor, await seen(id));
    expect(await countAlerts(patient.userId)).toBe(1);

    // Without access to the file any more, the visit is gone too.
    await db.familyLink.updateMany({ data: { proxyAccess: "VIEW" } });
    expect((await listPatientVisits(patient.actor, upcoming)).items).toEqual(
      [],
    );
    await expect(
      cancelVisit(patient.actor, await seen(id)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("is never a stranger's", async () => {
    const { id } = await bookAt("17:00");
    const stranger = await createTestDoctor("stranger");
    const visit = await seen(id);
    const move = { ...visit, startsAt: at("18:00") };
    for (const attempt of [
      () => cancelVisit(other.actor, visit),
      () => rescheduleVisit(other.actor, move),
      () => acceptProposal(other.actor, visit),
      () => acceptRequest(stranger.actor, visit),
      () => acceptRequest(patient.actor, visit),
      () => declineRequest(stranger.actor, { ...visit, reason: "No" }),
      () => proposeTime(stranger.actor, move),
      () => moveUpRequest(stranger.actor, move),
    ])
      await expect(attempt()).rejects.toMatchObject(NOT_FOUND);
    expect((await listPatientVisits(other.actor, upcoming)).items).toEqual([]);
    expect((await listRequests(stranger.actor)).total).toBe(0);
  });
});
