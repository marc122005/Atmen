import "server-only";

import { TRPCError } from "@trpc/server";

import { addDays, fromCairoLocal, toCairo } from "~/lib/time";
import {
  NEXT_STEPS,
  type ScheduleInput,
  type VisitDecline,
  type VisitInput,
  type VisitListInput,
  type VisitMove,
  type VisitStepInput,
} from "~/schemas/visit";
import { db } from "~/server/db";
import type { Actor, Transaction } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { ACTIVE_VISITS, findSlot } from "~/server/services/availability";
import { holdTime, slotTaken } from "~/server/services/booking";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { approvedDoctor, isActiveConsent } from "~/server/services/consent";
import {
  notifyAboutVisit,
  type VisitEvent,
} from "~/server/services/visit-notifications";
import type { Prisma } from "../../../generated/prisma/client";
import { AppointmentStatus } from "../../../generated/prisma/enums";

/** More than a doctor answers in one go. The next ones appear as these are answered. */
const REQUESTS_SHOWN = 50;
/** Before the patient arrives. Later on only the doctor changes a visit. */
const CHANGEABLE = [
  "REQUESTED",
  "CONFIRMED",
] as const satisfies AppointmentStatus[];

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
/** The other side did something in the meantime, or the time has passed. */
const changed = () =>
  new TRPCError({ code: "CONFLICT", message: "VISIT_CHANGED" });

/** A patient's own visits, and those they booked for a relative whose file they still manage. */
export const visitsOf = (userId: string) =>
  ({
    OR: [
      { patient: { userId } },
      {
        bookedById: userId,
        patient: {
          familyLinks: {
            some: {
              relative: { userId },
              status: "ACTIVE",
              proxyAccess: "MANAGE",
            },
          },
        },
      },
    ],
  }) satisfies Prisma.AppointmentWhereInput;

export async function listPatientVisits(
  { actorUserId }: Actor,
  { when, ...page }: VisitListInput,
) {
  if (!actorUserId) throw notFound();
  const upcoming = {
    status: { in: [...ACTIVE_VISITS] },
    endsAt: { gt: new Date() },
  } satisfies Prisma.AppointmentWhereInput;
  const order = when === "upcoming" ? "asc" : "desc";
  const rows = await db.appointment.findMany({
    ...pageArgs(page),
    where: {
      ...visitsOf(actorUserId),
      ...(when === "upcoming" ? upcoming : { NOT: upcoming }),
    },
    orderBy: [{ startsAt: order }, { id: order }],
    select: {
      id: true,
      updatedAt: true,
      status: true,
      startsAt: true,
      visitType: true,
      branchId: true,
      feePiasters: true,
      proposedStartsAt: true,
      cancelReason: true,
      doctorId: true,
      doctor: {
        select: {
          user: { select: { name: true } },
          specialties: {
            where: { isPrimary: true },
            select: { specialty: { select: { nameAr: true, nameEn: true } } },
          },
        },
      },
      clinic: { select: { nameAr: true, nameEn: true } },
      branch: {
        select: { area: { select: { nameAr: true, nameEn: true } } },
      },
      patient: { select: { userId: true, fullName: true } },
      review: { select: { rating: true } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(
      ({
        updatedAt,
        doctor,
        branch,
        patient,
        cancelReason,
        review,
        ...visit
      }) => ({
        ...visit,
        version: updatedAt,
        doctorName: doctor.user.name,
        specialty: doctor.specialties[0]?.specialty ?? null,
        area: branch?.area ?? null,
        /** Null for their own visit. */
        patientName: patient?.userId === actorUserId ? null : patient?.fullName,
        /** The stars they gave. Null when they didn't yet. */
        rating: review?.rating ?? null,
        /** Why the doctor said no. */
        declineReason: visit.status === "DECLINED" ? cancelReason : null,
      }),
    ),
    nextCursor,
  };
}

/** The requests a doctor still has to answer, the urgent ones first. */
export async function listRequests(actor: Actor) {
  const where = {
    doctorId: await getApprovedDoctorId(actor),
    status: "REQUESTED",
    startsAt: { gt: new Date() },
    // Only the app sends requests, and only for someone with a file.
    patient: { isNot: null },
  } satisfies Prisma.AppointmentWhereInput;
  const [total, rows] = await Promise.all([
    db.appointment.count({ where }),
    db.appointment.findMany({
      where,
      take: REQUESTS_SHOWN,
      orderBy: [
        { urgency: { sort: "desc", nulls: "last" } },
        { startsAt: "asc" },
        { id: "asc" },
      ],
      select: {
        id: true,
        doctorId: true,
        updatedAt: true,
        startsAt: true,
        visitType: true,
        branchId: true,
        reason: true,
        urgency: true,
        proposedStartsAt: true,
        clinic: { select: { nameAr: true, nameEn: true } },
        patient: { select: { fullName: true, dateOfBirth: true } },
      },
    }),
  ]);
  return {
    total,
    items: rows.map(({ updatedAt, patient, ...request }) => ({
      ...request,
      version: updatedAt,
      patientName: patient!.fullName,
      dateOfBirth: patient!.dateOfBirth,
    })),
  };
}

/** Everything in the doctor's days from `from` on, also what still waits for their answer. */
export async function listDoctorVisits(
  actor: Actor,
  { from, days }: ScheduleInput,
) {
  const doctorId = await getApprovedDoctorId(actor);
  const visits = await db.appointment.findMany({
    where: {
      doctorId,
      status: { notIn: ["CANCELLED", "DECLINED"] },
      startsAt: {
        gte: fromCairoLocal(from, "00:00"),
        lt: fromCairoLocal(addDays(from, days), "00:00"),
      },
    },
    // No more than a doctor can have: their visits never overlap (TIME-01).
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      updatedAt: true,
      status: true,
      startsAt: true,
      visitType: true,
      reason: true,
      urgency: true,
      feePiasters: true,
      patientId: true,
      patient: { select: { fullName: true, dateOfBirth: true } },
      clinicPatient: { select: { fullName: true, dateOfBirth: true } },
      clinic: { select: { nameAr: true, nameEn: true } },
      room: { select: { name: true } },
    },
  });
  const consents = await db.consent.findMany({
    where: {
      granteeDoctorId: doctorId,
      patientId: { in: visits.flatMap(({ patientId }) => patientId ?? []) },
      ...isActiveConsent(),
    },
    select: { patientId: true, expiresAt: true },
  });
  return visits.map(({ updatedAt, patient, clinicPatient, room, ...visit }) => {
    // One of them is always there (CHECK in SQL).
    const { fullName, dateOfBirth } = (patient ?? clinicPatient)!;
    const consent = consents.find(
      ({ patientId }) => patientId === visit.patientId,
    );
    return {
      ...visit,
      version: updatedAt,
      patientName: fullName,
      dateOfBirth,
      roomName: room?.name ?? null,
      /** Until when the patient shares records with the doctor. Null when they don't. */
      sharedUntil: consent?.expiresAt ?? null,
    };
  });
}

/** The patient arrived, is with the doctor, is done, or never came. */
export const setVisitStep = async (actor: Actor, input: VisitStepInput) =>
  setStep(await findDoctorVisit(actor, input), input);

/** The same from the desk of the clinic. */
export const setClinicVisitStep = async (
  { clinicId }: ClinicContext,
  input: VisitStepInput,
) => setStep(await findVisit({ id: input.appointmentId, clinicId }), input);

async function setStep(visit: Visit, { status, ...input }: VisitStepInput) {
  const now = new Date();
  const isToday = toCairo(visit.startsAt).date <= toCairo(now).date;
  // Nobody has missed a visit that hasn't begun.
  if (!isToday || (status === "NO_SHOW" && visit.startsAt > now))
    throw new TRPCError({ code: "BAD_REQUEST", message: "TOO_EARLY" });
  await change(visit, input, {
    from: Object.values(AppointmentStatus).filter((from) =>
      NEXT_STEPS[from].includes(status),
    ),
    data: { status, ...(status === "CHECKED_IN" && { checkedInAt: now }) },
    canHaveBegun: true,
  });
}

async function getApprovedDoctorId({ actorUserId }: Actor) {
  const doctor = actorUserId
    ? await db.doctor.findFirst({
        where: approvedDoctor(actorUserId),
        select: { id: true },
      })
    : null;
  if (!doctor) throw notFound();
  return doctor.id;
}

export async function acceptRequest(actor: Actor, input: VisitInput) {
  const visit = await findDoctorVisit(actor, input);
  await change(visit, input, {
    from: ["REQUESTED"],
    data: { status: "CONFIRMED", proposedStartsAt: null },
    message: { tell: "patient", event: "confirmed" },
  });
}

export async function declineRequest(
  actor: Actor,
  { reason, ...input }: VisitDecline,
) {
  const visit = await findDoctorVisit(actor, input);
  await change(visit, input, {
    from: ["REQUESTED"],
    data: {
      status: "DECLINED",
      proposedStartsAt: null,
      ...endedBy(actor),
      cancelReason: reason,
    },
    message: { tell: "patient", event: "declined" },
  });
}

/** Suggests another time. The patient keeps the first one until they answer. */
export async function proposeTime(
  actor: Actor,
  { startsAt, ...input }: VisitMove,
) {
  const visit = await findDoctorVisit(actor, input);
  await getSlot(visit, startsAt);
  await change(visit, input, {
    from: ["REQUESTED"],
    data: { proposedStartsAt: startsAt },
    message: { tell: "patient", event: "proposed" },
    when: startsAt,
  });
}

/** Accepts an urgent request for an earlier time. */
export async function moveUpRequest(
  actor: Actor,
  { startsAt, ...input }: VisitMove,
) {
  const visit = await findDoctorVisit(actor, input);
  if (startsAt >= visit.startsAt) throw changed();
  await move(visit, input, {
    startsAt,
    from: ["REQUESTED"],
    data: { status: "CONFIRMED" },
    message: { tell: "patient", event: "movedUp" },
  });
}

/** The time is free for someone else at once (TIME-03). */
export async function cancelVisit(actor: Actor, input: VisitInput) {
  const visit = await findPatientVisit(actor, input);
  await change(visit, input, {
    from: [...CHANGEABLE],
    data: { status: "CANCELLED", proposedStartsAt: null, ...endedBy(actor) },
    message: { tell: "doctor", event: "cancelled" },
  });
}

/**
 * Every visit that is still to come, also those for the family, because someone who closes their account
 * can't cancel them later. Only frees times, so no doctor's hours have to be held.
 */
export async function cancelAllVisits(tx: Transaction, actor: Actor) {
  if (!actor.actorUserId) throw notFound();
  const visits = await tx.appointment.updateManyAndReturn({
    where: {
      ...visitsOf(actor.actorUserId),
      status: { in: [...CHANGEABLE] },
      startsAt: { gt: new Date() },
      deletedAt: null,
    },
    data: { status: "CANCELLED", proposedStartsAt: null, ...endedBy(actor) },
    select: {
      id: true,
      startsAt: true,
      doctor: { select: { userId: true } },
    },
  });
  for (const { id, startsAt, doctor } of visits)
    await notifyAboutVisit(tx, {
      userId: doctor.userId,
      event: "cancelled",
      appointmentId: id,
      startsAt,
    });
}

/** Another time with the same doctor in the same place. The doctor answers again, unless they never do. */
export async function rescheduleVisit(
  actor: Actor,
  { startsAt, ...input }: VisitMove,
) {
  const visit = await findPatientVisit(actor, input);
  const isConfirmed = visit.doctor.autoConfirmBookings;
  await move(visit, input, {
    startsAt,
    from: [...CHANGEABLE],
    data: { status: isConfirmed ? "CONFIRMED" : "REQUESTED" },
    message: { tell: "doctor", event: isConfirmed ? "moved" : "requested" },
  });
}

/** The clinic gives a visit another time. Whether the doctor has confirmed it stays the same. */
export async function moveClinicVisit(
  { clinicId }: ClinicContext,
  { startsAt, ...input }: VisitMove,
) {
  const visit = await findVisit({ id: input.appointmentId, clinicId });
  await move(visit, input, {
    startsAt,
    from: [...CHANGEABLE],
    data: {},
    message: [
      {
        tell: "doctor",
        event: visit.status === "REQUESTED" ? "requested" : "moved",
      },
      { tell: "patient", event: "clinicMoved" },
    ],
  });
}

export async function cancelClinicVisit(
  { actor, clinicId }: ClinicContext,
  input: VisitInput,
) {
  const visit = await findVisit({ id: input.appointmentId, clinicId });
  await change(visit, input, {
    from: [...CHANGEABLE],
    data: { status: "CANCELLED", proposedStartsAt: null, ...endedBy(actor) },
    message: [
      { tell: "doctor", event: "cancelled" },
      { tell: "patient", event: "clinicCancelled" },
    ],
  });
}

/** Takes the time the doctor suggested. */
export async function acceptProposal(actor: Actor, input: VisitInput) {
  const visit = await findPatientVisit(actor, input);
  if (!visit.proposedStartsAt) throw changed();
  await move(visit, input, {
    startsAt: visit.proposedStartsAt,
    from: ["REQUESTED"],
    data: { status: "CONFIRMED" },
    message: { tell: "doctor", event: "moved" },
  });
}

const endedBy = ({ actorUserId }: Actor) => ({
  cancelledById: actorUserId,
  cancelledAt: new Date(),
});

const CHANGED_VISIT = {
  id: true,
  doctorId: true,
  status: true,
  startsAt: true,
  visitType: true,
  branchId: true,
  proposedStartsAt: true,
  bookedById: true,
  patient: { select: { userId: true } },
  doctor: { select: { userId: true, autoConfirmBookings: true } },
} as const satisfies Prisma.AppointmentSelect;

async function findVisit(where: Prisma.AppointmentWhereInput) {
  const visit = await db.appointment.findFirst({
    where,
    select: CHANGED_VISIT,
  });
  if (!visit) throw notFound();
  return visit;
}
type Visit = Awaited<ReturnType<typeof findVisit>>;

const findDoctorVisit = async (actor: Actor, { appointmentId }: VisitInput) =>
  findVisit({ id: appointmentId, doctorId: await getApprovedDoctorId(actor) });

async function findPatientVisit(
  { actorUserId }: Actor,
  { appointmentId }: VisitInput,
) {
  if (!actorUserId) throw notFound();
  return findVisit({ id: appointmentId, ...visitsOf(actorUserId) });
}

/** A free time for the same kind of visit in the same place. */
async function getSlot(
  { doctorId, visitType, branchId }: Visit,
  startsAt: Date,
) {
  const slot = await findSlot(doctorId, { startsAt, visitType, branchId });
  if (!slot) throw slotTaken();
  return slot;
}

type Message = { tell: "patient" | "doctor"; event: VisitEvent };
type Change = {
  from: AppointmentStatus[];
  data: Prisma.AppointmentUncheckedUpdateManyInput;
  /** Left out when nobody needs a message. */
  message?: Message | Message[];
  /** Also once the visit has begun. */
  canHaveBegun?: boolean;
  /** The time in the message, when it isn't the time of the visit. */
  when?: Date;
};

async function move(
  visit: Visit,
  input: VisitInput,
  { startsAt, data, ...rest }: Change & { startsAt: Date },
) {
  const slot = await getSlot(visit, startsAt);
  await change(visit, input, {
    ...rest,
    data: {
      ...data,
      startsAt,
      endsAt: new Date(slot.endsAt),
      proposedStartsAt: null,
      // A reminder for the old time says nothing about the new one.
      reminderSentAt: null,
    },
    when: startsAt,
  });
}

/** Everything that changes a visit, so two people can never do it at the same moment. */
async function change(
  visit: Visit,
  { version }: VisitInput,
  { from, data, message = [], canHaveBegun, when = visit.startsAt }: Change,
) {
  await holdTime(visit.doctorId, () =>
    db.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: {
          id: visit.id,
          updatedAt: version,
          status: { in: from },
          ...(!canHaveBegun && { startsAt: { gt: new Date() } }),
          deletedAt: null,
        },
        data,
      });
      if (!count) throw changed();
      for (const { tell, event } of [message].flat()) {
        const { doctor, patient, bookedById } = visit;
        // A child has no account, so whoever booked is told. Someone only the clinic knows has nobody.
        const userId =
          tell === "doctor"
            ? doctor.userId
            : patient && (patient.userId ?? bookedById);
        if (userId)
          await notifyAboutVisit(tx, {
            userId,
            event,
            appointmentId: visit.id,
            startsAt: when,
          });
      }
    }),
  );
}
