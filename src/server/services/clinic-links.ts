import "server-only";

import { TRPCError } from "@trpc/server";

import { LINK_RETRY_DAYS } from "~/lib/constants";
import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { takeAttempt } from "~/server/lib/ratelimit";
import { addCalendarEvents } from "~/server/services/calendar-events";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { notify } from "~/server/services/notifications";

/**
 * Connects someone a clinic has registered to their own Atmen account, after they agree. The clinic sees
 * nothing more because of it: their file still needs a consent (AUTHZ-07). They see their visits there.
 */

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** When a clinic may ask the same person again. The same for everyone, so it says nothing about them. */
export const getNextLinkRequest = (requestedAt: Date | null) =>
  requestedAt && daysAfter(requestedAt, LINK_RETRY_DAYS);

/**
 * Asks whoever has this phone number and date of birth. The clinic is never told if that is someone:
 * otherwise it could be used to find out who is on Atmen.
 */
export async function requestLink(
  { clinicId, clinicDb }: ClinicContext,
  clinicPatientId: string,
): Promise<void> {
  const person = await clinicDb.clinicPatient.findUnique({
    where: { id: clinicPatientId },
    select: {
      phoneHash: true,
      dateOfBirth: true,
      linkStatus: true,
      linkRequestedAt: true,
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });
  if (!person) throw notFound();
  const { phoneHash, dateOfBirth, clinic } = person;
  const next = getNextLinkRequest(person.linkRequestedAt);
  if (person.linkStatus === "ACTIVE" || (next && next > new Date()))
    throw new TRPCError({ code: "CONFLICT", message: "ALREADY_ASKED" });
  if (!phoneHash || !dateOfBirth)
    throw new TRPCError({ code: "BAD_REQUEST", message: "DETAILS_MISSING" });
  // Changing the details and back would start the wait again.
  if (!(await takeAttempt("clinic-link", [`${clinicId}:${phoneHash}`])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_ATTEMPTS",
    });

  const matches = await db.patient.findMany({
    where: {
      phoneHash,
      dateOfBirth,
      user: { role: "PATIENT", status: "APPROVED" },
    },
    take: 2,
    select: { id: true, user: { select: { id: true, locale: true } } },
  });
  // Twins with one phone: nobody can tell which of them it is.
  const match = matches.length === 1 ? matches[0] : undefined;

  await db.$transaction(async (tx) => {
    // Held, so two requests at once send one message.
    await tx.$queryRaw`
      SELECT 1 FROM clinic_patients
      WHERE id = ${clinicPatientId}::uuid AND clinic_id = ${clinicId}::uuid FOR UPDATE`;
    const current = await tx.clinicPatient.findUniqueOrThrow({
      where: { id: clinicPatientId, clinicId },
      select: { linkRequestedAt: true },
    });
    if (
      current.linkRequestedAt?.getTime() !== person.linkRequestedAt?.getTime()
    )
      throw new TRPCError({ code: "CONFLICT", message: "ALREADY_ASKED" });
    // Registered twice: they have answered, or will answer, the other one.
    const isAsked =
      match &&
      (await tx.clinicPatient.count({
        where: { clinicId, patientId: match.id, id: { not: clinicPatientId } },
      })) > 0;
    const isNew = match?.user && !isAsked;
    await tx.clinicPatient.update({
      where: { id: clinicPatientId, clinicId },
      data: {
        linkRequestedAt: new Date(),
        linkStatus: "PENDING",
        patientId: isNew ? match.id : null,
      },
      select: { id: true },
    });
    if (isNew)
      await notify(tx, {
        userId: match.user!.id,
        event: "clinicLink",
        values: {
          clinic: match.user!.locale === "ar" ? clinic.nameAr : clinic.nameEn,
        },
      });
  });
}

const ownPatient = ({ actorUserId }: Actor) => {
  if (!actorUserId) throw notFound();
  return { patient: { userId: actorUserId } };
};

/** The clinics that wait for the patient's answer. */
export const listLinkRequests = (actor: Actor) =>
  db.clinicPatient.findMany({
    where: {
      ...ownPatient(actor),
      linkStatus: "PENDING",
      clinic: { verificationStatus: "APPROVED" },
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });

export async function answerLinkRequest(
  actor: Actor,
  clinicPatientId: string,
  accept: boolean,
): Promise<void> {
  const owner = ownPatient(actor);
  await db.$transaction(async (tx) => {
    const { count } = await tx.clinicPatient.updateMany({
      where: { id: clinicPatientId, ...owner, linkStatus: "PENDING" },
      data: { linkStatus: accept ? "ACTIVE" : "REVOKED" },
    });
    if (!count) throw notFound();
    if (!accept) return;
    const { patientId } = await tx.clinicPatient.findUniqueOrThrow({
      where: { id: clinicPatientId },
      select: { patientId: true },
    });
    // So they see the visits the clinic booked for them before.
    const visits = await tx.appointment.updateManyAndReturn({
      where: { clinicPatientId, patientId: null },
      data: { patientId },
      select: { id: true },
    });
    await addCalendarEvents(
      tx,
      visits.map(({ id }) => id),
    );
  });
}
