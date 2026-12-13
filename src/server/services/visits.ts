import "server-only";

import { TRPCError } from "@trpc/server";

import type {
  VisitDecline,
  VisitInput,
  VisitListInput,
  VisitMove,
} from "~/schemas/visit";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { ACTIVE_VISITS, findSlot } from "~/server/services/availability";
import { holdTime, slotTaken } from "~/server/services/booking";
import { approvedDoctor } from "~/server/services/consent";
import {
  notifyAboutVisit,
  type VisitEvent,
} from "~/server/services/visit-notifications";
import type { Prisma } from "../../../generated/prisma/client";
import type { AppointmentStatus } from "../../../generated/prisma/enums";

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
const visitsOf = (userId: string) =>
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
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(
      ({ updatedAt, doctor, branch, patient, cancelReason, ...visit }) => ({
        ...visit,
        version: updatedAt,
        doctorName: doctor.user.name,
        specialty: doctor.specialties[0]?.specialty ?? null,
        area: branch?.area ?? null,
        /** Null for their own visit. */
        patientName: patient?.userId === actorUserId ? null : patient?.fullName,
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
    tell: "patient",
    event: "confirmed",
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
    tell: "patient",
    event: "declined",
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
    tell: "patient",
    event: "proposed",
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
    tell: "patient",
    event: "movedUp",
  });
}

/** The time is free for someone else at once (TIME-03). */
export async function cancelVisit(actor: Actor, input: VisitInput) {
  const visit = await findPatientVisit(actor, input);
  await change(visit, input, {
    from: [...CHANGEABLE],
    data: { status: "CANCELLED", proposedStartsAt: null, ...endedBy(actor) },
    tell: "doctor",
    event: "cancelled",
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
    tell: "doctor",
    event: isConfirmed ? "moved" : "requested",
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
    tell: "doctor",
    event: "moved",
  });
}

const endedBy = ({ actorUserId }: Actor) => ({
  cancelledById: actorUserId,
  cancelledAt: new Date(),
});

const CHANGED_VISIT = {
  id: true,
  doctorId: true,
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

type Change = {
  from: AppointmentStatus[];
  data: Prisma.AppointmentUncheckedUpdateManyInput;
  tell: "patient" | "doctor";
  event: VisitEvent;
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
  { from, data, tell, event, when = visit.startsAt }: Change,
) {
  await holdTime(visit.doctorId, () =>
    db.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: {
          id: visit.id,
          updatedAt: version,
          status: { in: from },
          startsAt: { gt: new Date() },
          deletedAt: null,
        },
        data,
      });
      if (!count) throw changed();
      await notifyAboutVisit(tx, {
        // A child has no account, so whoever booked is told.
        userId:
          tell === "doctor"
            ? visit.doctor.userId
            : (visit.patient?.userId ?? visit.bookedById),
        event,
        appointmentId: visit.id,
        startsAt: when,
      });
    }),
  );
}
