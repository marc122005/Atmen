import "server-only";

import { TRPCError } from "@trpc/server";

import { daysAfter } from "~/lib/time";
import type { AccessRequest, ConsentApproval } from "~/schemas/consent";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { hasFamilyAccess } from "~/server/services/family-access";
import { notify } from "~/server/services/notifications";
import type { Prisma } from "../../../generated/prisma/client";
import type { RecordScope } from "../../../generated/prisma/enums";

/** The same answer whether something doesn't exist or isn't theirs, so nobody can tell (API-05). */
const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** A doctor whose account and license are both approved right now (AUTH-03). */
export const approvedDoctor = (userId: string) =>
  ({
    userId,
    verificationStatus: "APPROVED",
    user: { role: "DOCTOR", status: "APPROVED" },
  }) satisfies Prisma.DoctorWhereInput;

/**
 * A consent that works right now. An expired one can still be ACTIVE in the database (JOB-03), and a closed
 * account's file is locked for everyone (PRIV-07).
 */
export const isActiveConsent = () =>
  ({
    status: "ACTIVE",
    expiresAt: { gt: new Date() },
    patient: { lockedAt: null },
  }) satisfies Prisma.ConsentWhereInput;

/**
 * The only way to a patient's medical data (AUTHZ-03). Call it before reading anything, with the scope of
 * what is read. With several scopes, all of them must be allowed. It looks at the database every time, so revoking works at once and an expired consent is refused
 * even if its status hasn't changed yet (JOB-03). Every attempt is in the audit log, also refused ones.
 *
 * Patients may open their own file, and what a relative shares with them: give the `recordId` too, because
 * a private record is never shared with family. A clinic's staff may not: nobody can give a clinic a
 * consent yet.
 */
export async function assertConsent({
  actor,
  patientId,
  scope,
  recordId,
}: {
  actor: Actor;
  patientId: string;
  scope: RecordScope | RecordScope[];
  /** When one record is opened, so the log says which one. */
  recordId?: string;
}): Promise<void> {
  const scopes = Array.isArray(scope) ? scope : [scope];
  const allowed = await hasAccess(actor, patientId, scopes, recordId);
  // If this throws, nothing is shown (AUDIT-01).
  await writeAudit({
    ...actor,
    action: "RECORD_VIEWED",
    patientId,
    resourceType: recordId ? "medical_record" : "patient",
    resourceId: recordId ?? patientId,
    metadata: { scopes, allowed },
  });
  if (!allowed) throw notFound();
}

async function hasAccess(
  { actorUserId, actorRole }: Actor,
  patientId: string,
  scopes: RecordScope[],
  recordId?: string,
) {
  // Nothing was asked for, so there is nothing to allow.
  if (!actorUserId || !scopes.length) return false;
  if (actorRole === "PATIENT") {
    const own = { id: patientId, userId: actorUserId };
    if ((await db.patient.count({ where: own })) > 0) return true;
    for (const scope of scopes) {
      const part = { patientId, scope, recordId, need: "VIEW" } as const;
      if (!(await hasFamilyAccess(actorUserId, part))) return false;
    }
    return true;
  }
  if (actorRole !== "DOCTOR") return false;
  const count = await db.consent.count({
    where: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctor: approvedDoctor(actorUserId),
      ...isActiveConsent(),
      scopes: { hasEvery: scopes },
    },
  });
  return count > 0;
}

/**
 * A doctor asks to see parts of a file. Only for a patient they have an appointment with: otherwise
 * anyone could send requests to strangers, or find out who is a patient.
 */
export async function requestAccess(
  actor: Actor,
  { patientId, scopes, purpose, durationDays }: AccessRequest,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  return db.$transaction(async (tx) => {
    const doctor = await tx.doctor.findFirst({
      where: approvedDoctor(actorUserId),
      select: { id: true, userId: true, user: { select: { name: true } } },
    });
    const appointment =
      doctor &&
      (await tx.appointment.findFirst({
        where: {
          patientId,
          patient: { lockedAt: null },
          doctorId: doctor.id,
          status: { notIn: ["CANCELLED", "DECLINED"] },
        },
        select: { id: true, patient: { select: { userId: true } } },
      }));
    if (!appointment) throw notFound();

    // An expired consent still counts as open in the database until its status changes.
    const grantee = { patientId, granteeDoctorId: doctor.id };
    await tx.consent.updateMany({
      where: { ...grantee, status: "ACTIVE", expiresAt: { lte: new Date() } },
      data: { status: "EXPIRED" },
    });
    const open = await tx.consent.count({
      where: { ...grantee, status: { in: ["REQUESTED", "ACTIVE"] } },
    });
    if (open)
      throw new TRPCError({
        code: "CONFLICT",
        message: "CONSENT_ALREADY_OPEN",
      });

    // Two requests at the same moment: a unique index refuses the second one.
    const { id } = await tx.consent.create({
      data: {
        ...grantee,
        granteeType: "DOCTOR",
        requestedById: doctor.userId,
        scopes,
        purpose,
        requestedDurationDays: durationDays,
      },
      select: { id: true },
    });
    await writeConsentAudit(tx, actor, "CONSENT_REQUESTED", {
      id,
      patientId,
      scopes,
      durationDays,
    });
    const patientUserId = appointment.patient?.userId;
    if (patientUserId)
      await notify(tx, {
        userId: patientUserId,
        event: "access.requested",
        values: { name: doctor.user.name },
        data: { consentId: id },
      });
    return { id };
  });
}

/** The patient says yes. Access starts now. */
export const approveConsent = (
  actor: Actor,
  { consentId, scopes, durationDays }: ConsentApproval,
) => {
  const now = new Date();
  return changeOwnConsent(actor, consentId, {
    from: "REQUESTED",
    data: {
      status: "ACTIVE",
      scopes,
      respondedAt: now,
      startsAt: now,
      expiresAt: daysAfter(now, durationDays),
    },
    action: "CONSENT_GRANTED",
    event: "access.approved",
    durationDays,
  });
};

export const rejectConsent = (actor: Actor, consentId: string) =>
  changeOwnConsent(actor, consentId, {
    from: "REQUESTED",
    data: { status: "REJECTED", respondedAt: new Date() },
    action: "CONSENT_REJECTED",
  });

/** The patient takes access back. assertConsent refuses from then on. */
export const revokeConsent = (actor: Actor, consentId: string) =>
  changeOwnConsent(actor, consentId, {
    from: "ACTIVE",
    data: {
      status: "REVOKED",
      revokedAt: new Date(),
      revokedById: actor.actorUserId,
    },
    action: "CONSENT_REVOKED",
    event: "access.revoked",
  });

/**
 * Takes all access back and answers every request with no, for an account that closes. Returns what to write
 * in the audit log, which has to come last in the transaction.
 */
export async function endAllConsents(
  tx: Transaction,
  actor: Actor,
  patientId: string,
) {
  const now = new Date();
  const select = {
    id: true,
    scopes: true,
    granteeDoctor: { select: { userId: true } },
  } as const;
  const rejected = await tx.consent.updateManyAndReturn({
    where: { patientId, status: "REQUESTED" },
    data: { status: "REJECTED", respondedAt: now },
    select,
  });
  const revoked = await tx.consent.updateManyAndReturn({
    where: { patientId, status: "ACTIVE" },
    data: {
      status: "REVOKED",
      revokedAt: now,
      revokedById: actor.actorUserId,
    },
    select,
  });
  for (const { id, granteeDoctor } of revoked)
    if (granteeDoctor)
      await notify(tx, {
        userId: granteeDoctor.userId,
        event: "access.revoked",
        data: { consentId: id },
      });
  const describe =
    (action: ConsentAction) =>
    ({ id, scopes }: { id: string; scopes: RecordScope[] }) =>
      getConsentEntry(actor, action, { id, patientId, scopes });
  return [
    ...rejected.map(describe("CONSENT_REJECTED")),
    ...revoked.map(describe("CONSENT_REVOKED")),
  ];
}

/** Changes a consent of the patient who is asking, if it still has the status `from`. */
async function changeOwnConsent(
  actor: Actor,
  consentId: string,
  {
    from,
    data,
    action,
    event,
    durationDays,
  }: {
    from: "REQUESTED" | "ACTIVE";
    data: Prisma.ConsentUncheckedUpdateManyInput;
    action: ConsentAction;
    /** What the doctor is told. */
    event?: "access.approved" | "access.revoked";
    durationDays?: number;
  },
) {
  if (!actor.actorUserId) throw notFound();
  const patient = { userId: actor.actorUserId };
  return db.$transaction(async (tx) => {
    // Checks and changes in one step, so two answers at the same moment can't both count.
    const [changed] = await tx.consent.updateManyAndReturn({
      where: { id: consentId, status: from, patient },
      data,
      select: {
        id: true,
        patientId: true,
        scopes: true,
        granteeDoctor: { select: { userId: true } },
      },
    });
    if (!changed) throw notFound();
    await writeConsentAudit(tx, actor, action, { ...changed, durationDays });
    if (event && changed.granteeDoctor)
      await notify(tx, {
        userId: changed.granteeDoctor.userId,
        event,
        data: { consentId },
      });
    return { id: changed.id };
  });
}

type ConsentAction =
  | "CONSENT_REQUESTED"
  | "CONSENT_GRANTED"
  | "CONSENT_REJECTED"
  | "CONSENT_REVOKED";

type ConsentChange = {
  id: string;
  patientId: string;
  scopes: RecordScope[];
  durationDays?: number;
};

const getConsentEntry = (
  actor: Actor,
  action: ConsentAction,
  { id, patientId, scopes, durationDays }: ConsentChange,
) => ({
  ...actor,
  action,
  patientId,
  resourceType: "consent",
  resourceId: id,
  metadata: { scopes, ...(durationDays && { durationDays }) },
});

/** In the same transaction as the change: both are saved or neither (DATA-18). */
const writeConsentAudit = (
  tx: Transaction,
  actor: Actor,
  action: ConsentAction,
  consent: ConsentChange,
) => writeAudit(getConsentEntry(actor, action, consent), tx);
