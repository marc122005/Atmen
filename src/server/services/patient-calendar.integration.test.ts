import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { addDays, daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { book, bookAtDesk, listBookingPeople } from "~/server/services/booking";
import { answerLinkRequest } from "~/server/services/clinic-links";
import { setClinicAutoConfirm } from "~/server/services/clinic-settings";
import { updateDoctorFees } from "~/server/services/doctor-profile";
import { setWorkingHours } from "~/server/services/doctor-schedule";
import { addDependent } from "~/server/services/family";
import { listCalendarEvents } from "~/server/services/patient-calendar";
import {
  acceptClinicRequest,
  acceptProposal,
  cancelAllVisits,
  cancelClinicVisit,
  cancelVisit,
  declineClinicRequest,
  moveClinicVisit,
  proposeClinicTime,
  rescheduleVisit,
  setClinicVisitStep,
} from "~/server/services/visits";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

let clinic: Awaited<ReturnType<typeof createTestClinic>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
let date: string;

const desk = () => ({
  actor: {
    actorUserId: clinic.ownerId,
    actorRole: "CLINIC_OWNER" as const,
    ip: null,
    userAgent: null,
  },
  clinicId: clinic.clinicId,
  clinicDb: createClinicDb(clinic.clinicId),
});

beforeEach(async () => {
  ({ date } = toCairo(daysAfter(new Date(), 3)));
  clinic = await createTestClinic("heart");
  doctor = await createTestDoctor("doctor");
  patient = await createTestPatient("patient");
  await db.clinicMember.create({
    data: {
      clinicId: clinic.clinicId,
      userId: doctor.userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
  await updateDoctorFees(doctor.actor, {
    inClinic: 40_000,
    telehealth: null,
    acceptsVideo: false,
  });
  await setWorkingHours(doctor.actor, {
    slotMinutes: 30,
    bufferMinutes: 0,
    hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "20:00",
      branchId: clinic.branchId,
    })),
  });
});

const at = (time: string) => fromCairoLocal(date, time);
const bookAt = (time: string, patientId?: string) =>
  book(patient.actor, {
    patientId,
    doctorId: doctor.doctorId,
    startsAt: at(time),
    visitType: "IN_CLINIC",
    branchId: clinic.branchId,
    reason: "Cough",
    idempotencyKey: randomUUID(),
  });
const seen = async (id: string) => ({
  appointmentId: id,
  version: (await db.appointment.findUniqueOrThrow({ where: { id } }))
    .updatedAt,
});
const getCalendar = (actor = patient.actor) =>
  listCalendarEvents(actor, { from: date, days: 1 });
const bookConfirmed = async (time: string) => {
  const { id } = await bookAt(time);
  await acceptClinicRequest(desk(), await seen(id));
  return id;
};

describe("the calendar of a patient", () => {
  it("has a visit once it is confirmed, with who, where and when", async () => {
    const { id } = await bookAt("17:00");
    expect(await getCalendar()).toEqual([]);
    await acceptClinicRequest(desk(), await seen(id));
    expect(await getCalendar()).toMatchObject([
      {
        appointmentId: id,
        status: "CONFIRMED",
        startsAt: at("17:00"),
        endsAt: at("17:30"),
        doctorName: "doctor",
        clinic: { nameEn: "heart" },
        branch: { name: "heart", addressLine: "heart" },
        visitType: "IN_CLINIC",
        feePiasters: 40_000,
        reason: "Cough",
        patientName: null,
      },
    ]);
  });

  it("has it at once when the clinic confirms by itself, or books at the desk", async () => {
    await setClinicAutoConfirm(desk(), true);
    const { id } = await bookAt("17:00");
    await db.clinicPatient.update({
      where: { id: clinic.clinicPatientId },
      data: { patientId: patient.patientId, linkStatus: "ACTIVE" },
    });
    const atDesk = await bookAtDesk(desk(), {
      clinicPatientId: clinic.clinicPatientId,
      doctorId: doctor.doctorId,
      branchId: clinic.branchId,
      startsAt: at("18:00"),
      idempotencyKey: randomUUID(),
    });
    expect(
      (await getCalendar()).map(({ appointmentId }) => appointmentId),
    ).toEqual([id, atDesk.id]);
  });

  it("has each visit once, however often its status changes", async () => {
    const id = await bookConfirmed("17:00");
    await db.appointment.update({
      where: { id },
      data: {
        startsAt: daysAfter(new Date(), -0.01),
        endsAt: daysAfter(new Date(), 0.01),
      },
    });
    for (const status of ["CHECKED_IN", "IN_PROGRESS", "COMPLETED"] as const)
      await setClinicVisitStep(desk(), { ...(await seen(id)), status });
    expect(await db.calendarEvent.findMany()).toMatchObject([
      { appointmentId: id, status: "CONFIRMED" },
    ]);
    // The database refuses a second one too.
    const { id: _, ...event } = await db.calendarEvent.findFirstOrThrow();
    await expect(db.calendarEvent.create({ data: event })).rejects.toThrow();
  });

  it("moves with the visit", async () => {
    const id = await bookConfirmed("17:00");
    await moveClinicVisit(desk(), {
      ...(await seen(id)),
      startsAt: at("18:00"),
    });
    expect(await getCalendar()).toMatchObject([
      { status: "CONFIRMED", startsAt: at("18:00"), endsAt: at("18:30") },
    ]);

    // The clinic has to answer this one again.
    await rescheduleVisit(patient.actor, {
      ...(await seen(id)),
      startsAt: at("19:00"),
    });
    expect(await getCalendar()).toMatchObject([
      { status: "TENTATIVE", startsAt: at("19:00") },
    ]);
    await proposeClinicTime(desk(), {
      ...(await seen(id)),
      startsAt: at("19:30"),
    });
    await acceptProposal(patient.actor, await seen(id));
    expect(await getCalendar()).toMatchObject([
      { status: "CONFIRMED", startsAt: at("19:30") },
    ]);
    expect(await db.calendarEvent.count()).toBe(1);
  });

  it("says when a visit was cancelled, by whoever", async () => {
    const ids = [
      await bookConfirmed("17:00"),
      await bookConfirmed("17:30"),
      await bookConfirmed("18:00"),
      await bookConfirmed("18:30"),
    ] as const;
    await cancelVisit(patient.actor, await seen(ids[0]));
    await cancelClinicVisit(desk(), await seen(ids[1]));
    await rescheduleVisit(patient.actor, {
      ...(await seen(ids[2])),
      startsAt: at("19:00"),
    });
    await declineClinicRequest(desk(), {
      ...(await seen(ids[2])),
      reason: "Away",
    });
    await db.$transaction((tx) => cancelAllVisits(tx, patient.actor));
    const events = await getCalendar();
    expect(events).toHaveLength(4);
    for (const { status } of events) expect(status).toBe("CANCELLED");
  });

  it("never has a request that wasn't confirmed", async () => {
    const [first, second] = [await bookAt("17:00"), await bookAt("18:00")];
    await declineClinicRequest(desk(), {
      ...(await seen(first.id)),
      reason: "Away",
    });
    await cancelVisit(patient.actor, await seen(second.id));
    expect(await db.calendarEvent.count()).toBe(0);
  });

  it("only shows the days that are asked for", async () => {
    await bookConfirmed("17:00");
    const next = { from: addDays(date, 1), days: 7 };
    expect(await listCalendarEvents(patient.actor, next)).toEqual([]);
  });
});

describe("whose calendar it is in", () => {
  it("is never a stranger's (TEST-02)", async () => {
    await bookConfirmed("17:00");
    const other = await createTestPatient("other");
    expect(await getCalendar(other.actor)).toEqual([]);
  });

  it("is the parent's for a child, while they manage the file", async () => {
    await addDependent(patient.actor, {
      name: "Child",
      dateOfBirth: "2020-01-01",
      sex: "MALE",
      relationship: "CHILD",
      bloodType: null,
    });
    const [, child] = await listBookingPeople(patient.actor);
    const { id } = await bookAt("17:00", child!.patientId);
    await acceptClinicRequest(desk(), await seen(id));
    expect(await getCalendar()).toMatchObject([{ patientName: "Child" }]);
    await db.familyLink.updateMany({ data: { proxyAccess: "VIEW" } });
    expect(await getCalendar()).toEqual([]);
  });

  it("gets what a clinic booked before the patient linked their account", async () => {
    const { clinicPatientId } = clinic;
    const { id } = await bookAtDesk(desk(), {
      clinicPatientId,
      doctorId: doctor.doctorId,
      branchId: clinic.branchId,
      startsAt: at("17:00"),
      idempotencyKey: randomUUID(),
    });
    expect(await db.calendarEvent.count()).toBe(0);
    await db.clinicPatient.update({
      where: { id: clinicPatientId },
      data: { patientId: patient.patientId, linkRequestedAt: new Date() },
    });
    await answerLinkRequest(patient.actor, clinicPatientId, true);
    expect(await getCalendar()).toMatchObject([{ appointmentId: id }]);
  });
});
