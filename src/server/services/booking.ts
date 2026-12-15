import "server-only";

import { TRPCError } from "@trpc/server";

import type { Booking } from "~/schemas/booking";
import type { DeskBooking } from "~/schemas/clinic-calendar";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import {
  findSlot,
  forgetSlots,
  type Slot,
} from "~/server/services/availability";
import { whoAnswers } from "~/server/services/booking-answers";
import { syncCalendarEvent } from "~/server/services/calendar-events";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { openFamilyFile } from "~/server/services/family-access";
import { assertBookingsOpen } from "~/server/services/platform-settings";
import {
  notifyAboutVisit,
  notifyClinicAboutVisit,
} from "~/server/services/visit-notifications";
import { Prisma } from "../../../generated/prisma/client";

const BOOKED = {
  id: true,
  status: true,
  startsAt: true,
  visitType: true,
  feePiasters: true,
} as const satisfies Prisma.AppointmentSelect;

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** The patient should choose another time (TIME-04). */
export const slotTaken = () =>
  new TRPCError({ code: "CONFLICT", message: "SLOT_TAKEN" });

type Person = { patientId: string | null; clinicPatientId?: string };
type Wanted = Omit<Booking, "patientId">;

/** For the patient, or for someone whose file they manage. */
export const book = (actor: Actor, { patientId, ...wanted }: Booking) =>
  saveOnce(actor, wanted, () => openFamilyFile(actor, patientId, "MANAGE"));

/** For someone the clinic has registered, in the hours that one of its doctors has there. */
export const bookAtDesk = (
  { actor, clinicDb }: ClinicContext,
  { clinicPatientId, ...wanted }: DeskBooking,
) =>
  saveOnce(actor, { ...wanted, visitType: "IN_CLINIC" }, async () => {
    const [person, branch] = await Promise.all([
      clinicDb.clinicPatient.findUnique({
        where: { id: clinicPatientId },
        select: { patientId: true, linkStatus: true },
      }),
      clinicDb.clinicBranch.findUnique({
        where: { id: wanted.branchId },
        select: { id: true },
      }),
    ]);
    if (!person || !branch) throw notFound();
    return {
      clinicPatientId,
      // Before they agree, their account has nothing to do with it.
      patientId: person.linkStatus === "ACTIVE" ? person.patientId : null,
    };
  });

/**
 * Books a time with a doctor. Everything that books goes through here (TIME-05). The fee and the length
 * of the visit are what the doctor set, never what was sent (PAY-04).
 *
 * The database decides who gets a time: an exclusion constraint refuses the second of two visits
 * (TIME-01). Sending the same `idempotencyKey` again gives the same visit (API-07).
 */
async function saveOnce(
  actor: Actor,
  booking: Wanted,
  openPerson: () => Promise<Person>,
) {
  const bookedById = actor.actorUserId;
  if (!bookedById) throw notFound();
  const { doctorId, idempotencyKey } = booking;
  const findEarlier = () =>
    db.appointment.findFirst({
      where: { idempotencyKey, bookedById },
      select: BOOKED,
    });

  const { patientId, clinicPatientId } = await openPerson();
  const earlier = await findEarlier();
  if (earlier) return earlier;
  await assertBookingsOpen();
  const slot = await findSlot(doctorId, booking);
  if (!slot) {
    // Taken by the same request a moment ago, or by someone else.
    const own = await findEarlier();
    if (own) return own;
    throw slotTaken();
  }

  try {
    return await holdTime(doctorId, () =>
      saveBooking({
        booking,
        slot,
        person: { patientId, clinicPatientId },
        bookedById,
      }),
    );
  } catch (error) {
    if (!isRepeated(error) && !(error instanceof TRPCError)) throw error;
    const own = await findEarlier();
    if (own) return own;
    throw slotTaken();
  }
}

/**
 * Saves something that takes or frees a doctor's time. When someone else has that time, it says so and
 * the free times are looked up again.
 */
export async function holdTime<T>(doctorId: string, save: () => Promise<T>) {
  try {
    // Postgres stops one of two that wait for each other. The other one may have failed too.
    return await save().catch((error: unknown) => {
      if (isDeadlock(error)) return save();
      throw error;
    });
  } catch (error) {
    throw isOverlap(error) || isDeadlock(error) ? slotTaken() : error;
  } finally {
    await forgetSlots(doctorId);
  }
}

function saveBooking({
  booking: { doctorId, reason, idempotencyKey },
  slot,
  person,
  bookedById,
}: {
  booking: Wanted;
  slot: Slot;
  person: Person;
  bookedById: string;
}) {
  const { visitType, clinicId, branchId } = slot;
  return db.$transaction(async (tx) => {
    const doctor = await tx.doctor.findUniqueOrThrow({
      where: { id: doctorId },
      select: {
        userId: true,
        autoConfirmBookings: true,
        feeInClinicPiasters: true,
        feeTelehealthPiasters: true,
      },
    });
    const isDesk = person.clinicPatientId !== undefined;
    // The clinic booked it itself, so there is nothing to answer.
    const askedClinicId =
      !isDesk && (await whoAnswers(tx, { doctorId, clinicId })) === "CLINIC"
        ? clinicId
        : null;
    const { autoConfirmBookings } = askedClinicId
      ? await tx.clinic.findUniqueOrThrow({
          where: { id: askedClinicId },
          select: { autoConfirmBookings: true },
        })
      : doctor;
    const isConfirmed = isDesk || autoConfirmBookings;
    const event = isConfirmed ? "booked" : "requested";
    const { patient, ...appointment } = await tx.appointment.create({
      data: {
        doctorId,
        ...person,
        bookedById,
        visitType,
        clinicId,
        branchId,
        startsAt: new Date(slot.startsAt),
        endsAt: new Date(slot.endsAt),
        status: isConfirmed ? "CONFIRMED" : "REQUESTED",
        source: isDesk ? "CLINIC_DESK" : "PATIENT_APP",
        reason: reason === "" ? null : reason,
        feePiasters:
          visitType === "TELEHEALTH"
            ? doctor.feeTelehealthPiasters
            : doctor.feeInClinicPiasters,
        idempotencyKey,
      },
      select: { ...BOOKED, patient: { select: { userId: true } } },
    });
    if (isConfirmed) await syncCalendarEvent(tx, appointment.id);
    const about = {
      event,
      appointmentId: appointment.id,
      startsAt: appointment.startsAt,
    } as const;
    if (askedClinicId)
      await notifyClinicAboutVisit(tx, { clinicId: askedClinicId, ...about });
    // What the clinic has to answer isn't the doctor's yet.
    if (!askedClinicId || isConfirmed)
      await notifyAboutVisit(tx, { userId: doctor.userId, ...about });
    if (isDesk && patient?.userId)
      await notifyAboutVisit(tx, {
        userId: patient.userId,
        event: "clinicBooked",
        appointmentId: appointment.id,
        startsAt: appointment.startsAt,
      });
    return appointment;
  });
}

const hasCode = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** Two transactions that wait for each other (40P01). */
const isDeadlock = (error: unknown) =>
  hasCode(error, "P2034") || /deadlock detected/i.test(String(error));
/** The same idempotency key, saved by a request at the same moment. */
const isRepeated = (error: unknown) => hasCode(error, "P2002");
/** Prisma has no code of its own for an exclusion constraint (23P01), but it gives its name. */
const isOverlap = (error: unknown) =>
  String(error).includes("no_overlapping_appointments");

/** Who someone can book for: themselves first, then the relatives whose file they manage. */
export async function listBookingPeople(actor: Actor) {
  const own = await openFamilyFile(actor, undefined, "MANAGE");
  const [{ fullName }, links] = await Promise.all([
    db.patient.findUniqueOrThrow({
      where: { id: own.patientId },
      select: { fullName: true },
    }),
    db.familyLink.findMany({
      where: {
        relativePatientId: own.patientId,
        status: "ACTIVE",
        proxyAccess: "MANAGE",
      },
      orderBy: { id: "asc" },
      select: { patient: { select: { id: true, fullName: true } } },
    }),
  ]);
  return [
    { patientId: own.patientId, name: fullName },
    ...links.map(({ patient }) => ({
      patientId: patient.id,
      name: patient.fullName,
    })),
  ];
}
