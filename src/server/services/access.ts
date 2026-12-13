import "server-only";

import type { AccessLogInput } from "~/schemas/consent";
import { db } from "~/server/db";
import { type Actor, readAuditMetadata } from "~/server/lib/audit";
import { notFound } from "~/server/services/medical-record";
import type { Prisma } from "../../../generated/prisma/client";
import type { AuditAction } from "../../../generated/prisma/enums";

/** What the Access & privacy page shows. Changing a consent is in consent.ts. */

async function getOwnPatientId({ actorUserId }: Actor) {
  if (!actorUserId) throw notFound();
  const patient = await db.patient.findUnique({
    where: { userId: actorUserId },
    select: { id: true },
  });
  if (!patient) throw notFound();
  return patient.id;
}

const GRANTEE = {
  granteeDoctor: {
    select: {
      id: true,
      verificationStatus: true,
      user: { select: { name: true, status: true } },
      specialties: {
        orderBy: { isPrimary: "desc" },
        take: 1,
        select: { specialty: { select: { nameAr: true, nameEn: true } } },
      },
    },
  },
  granteeClinic: { select: { nameAr: true, nameEn: true } },
} satisfies Prisma.ConsentSelect;

function toGrantee({
  granteeDoctor: doctor,
  granteeClinic,
}: Prisma.ConsentGetPayload<{ select: typeof GRANTEE }>) {
  return {
    doctor: doctor && {
      name: doctor.user.name,
      specialty: doctor.specialties[0]?.specialty ?? null,
      /** Right now: a doctor can lose it after asking. */
      isVerified:
        doctor.verificationStatus === "APPROVED" &&
        doctor.user.status === "APPROVED",
    },
    clinic: granteeClinic,
  };
}

/**
 * The requests that wait for the patient, and who has access now. Not in pages: there is at most one of
 * them for each doctor (unique index).
 */
export async function listOwnConsents(actor: Actor) {
  const patientId = await getOwnPatientId(actor);
  const now = new Date();
  const [requests, active] = await Promise.all([
    db.consent.findMany({
      where: { patientId, status: "REQUESTED" },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        scopes: true,
        purpose: true,
        requestedDurationDays: true,
        granteeDoctorId: true,
        ...GRANTEE,
      },
    }),
    db.consent.findMany({
      // An expired one can still be ACTIVE in the database (JOB-03).
      where: { patientId, status: "ACTIVE", expiresAt: { gt: now } },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      select: { id: true, scopes: true, expiresAt: true, ...GRANTEE },
    }),
  ]);
  const visits = await db.appointment.findMany({
    where: {
      patientId,
      doctorId: { in: requests.flatMap((row) => row.granteeDoctorId ?? []) },
      startsAt: { gte: now },
      status: { notIn: ["CANCELLED", "DECLINED"] },
    },
    orderBy: { startsAt: "asc" },
    distinct: ["doctorId"],
    select: {
      doctorId: true,
      startsAt: true,
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });
  return {
    requests: requests.map(
      ({ granteeDoctor, granteeClinic, granteeDoctorId, ...request }) => {
        const visit = visits.find((row) => row.doctorId === granteeDoctorId);
        return {
          ...request,
          ...toGrantee({ granteeDoctor, granteeClinic }),
          /** The next one with this doctor. */
          visit: visit
            ? { startsAt: visit.startsAt, clinic: visit.clinic }
            : null,
        };
      },
    ),
    active: active.map(({ granteeDoctor, granteeClinic, ...consent }) => ({
      ...consent,
      ...toGrantee({ granteeDoctor, granteeClinic }),
    })),
  };
}

/** Everything that can happen to a patient's file. */
const FILE_ACTIONS = [
  "RECORD_VIEWED",
  "RECORD_CREATED",
  "RECORD_AMENDED",
  "RECORD_EXPORTED",
  "FILE_URL_ISSUED",
  "AI_QUERY",
  "CONSENT_REQUESTED",
  "CONSENT_GRANTED",
  "CONSENT_REJECTED",
  "CONSENT_REVOKED",
  "BREAK_GLASS_OPENED",
] as const satisfies AuditAction[];
type FileAction = (typeof FILE_ACTIONS)[number];

/** What patients do themselves every day stays out, so it doesn't bury what others did. */
const SHOWN_WHEN_OWN = [
  "RECORD_EXPORTED",
  "AI_QUERY",
  "CONSENT_GRANTED",
  "CONSENT_REJECTED",
  "CONSENT_REVOKED",
] as const satisfies FileAction[];

/** The audit entries about the patient's own file, newest first (AUDIT-06). */
export async function listAccessLog(
  actor: Actor,
  { cursor, limit }: AccessLogInput,
) {
  const patientId = await getOwnPatientId(actor);
  const { actorUserId } = actor;
  const rows = await db.auditLog.findMany({
    where: {
      patientId,
      action: { in: [...FILE_ACTIONS] },
      // No two entries have the same time: see `writeAudit`.
      ...(cursor && { createdAt: { lt: cursor } }),
      OR: [
        { action: { in: [...SHOWN_WHEN_OWN] } },
        { actorUserId: null },
        { actorUserId: { not: actorUserId } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    select: {
      id: true,
      createdAt: true,
      action: true,
      actorUserId: true,
      actorRole: true,
      resourceType: true,
      resourceId: true,
      metadata: true,
    },
  });
  const entries = rows.slice(0, limit);

  const [doctors, consents, relatives] = await Promise.all([
    // Doctors and family are named. Anyone else has a right to privacy too, such as another patient.
    db.user.findMany({
      where: {
        id: {
          in: entries.flatMap((row) =>
            row.actorRole === "DOCTOR" ? (row.actorUserId ?? []) : [],
          ),
        },
      },
      select: { id: true, name: true },
    }),
    db.consent.findMany({
      where: {
        patientId,
        id: {
          in: entries.flatMap((row) =>
            row.action.startsWith("CONSENT_") ? (row.resourceId ?? []) : [],
          ),
        },
      },
      select: { id: true, ...GRANTEE },
    }),
    // Also the ones who are not linked any more: the patient knew them.
    db.familyLink.findMany({
      where: { patientId },
      select: {
        id: true,
        relative: { select: { userId: true, fullName: true } },
      },
    }),
  ]);
  const findRelative = (isThem: (row: (typeof relatives)[number]) => boolean) =>
    relatives.find(isThem)?.relative.fullName ?? null;

  return {
    items: entries.map(
      ({ actorUserId: by, resourceId, metadata, ...entry }) => {
        const consent = consents.find(({ id }) => id === resourceId);
        const { scopes, allowed, durationDays } = readAuditMetadata(metadata);
        return {
          id: entry.id,
          createdAt: entry.createdAt,
          action: entry.action as FileAction,
          actorRole: entry.actorRole,
          isEmergencyCard: ["emergency_card", "break_glass_access"].includes(
            entry.resourceType,
          ),
          isOwn: by === actorUserId,
          doctorName: doctors.find(({ id }) => id === by)?.name ?? null,
          /** Someone in the family who did this. */
          relativeName: findRelative(({ relative }) => relative.userId === by),
          isFamilyLink: entry.resourceType === "family_link",
          /** The relative whose access it is about. */
          familyGrantee: findRelative(({ id }) => id === resourceId),
          /** Whose access it is about. */
          grantee: consent ? toGrantee(consent) : null,
          scopes: scopes ?? [],
          isRefused: allowed === false,
          durationDays: durationDays ?? null,
        };
      },
    ),
    nextCursor: rows.length > limit ? entries.at(-1)!.createdAt : null,
  };
}
