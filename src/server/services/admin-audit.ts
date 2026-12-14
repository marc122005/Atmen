import "server-only";

import { TRPCError } from "@trpc/server";

import { addDays, fromCairoLocal } from "~/lib/time";
import {
  AUDIT_GROUPS,
  type AuditLogInput,
  type IncidentReview,
  type IncidentsInput,
} from "~/schemas/admin-audit";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import type { Prisma } from "../../../generated/prisma/client";

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Nobody for a search without a match, so it finds nothing instead of everything. */
async function findPeople(search: string): Promise<Prisma.AuditLogWhereInput> {
  const user = await db.user.findFirst({
    where: UUID.test(search) ? { id: search } : { email: search.toLowerCase() },
    select: { id: true },
  });
  const patient = await db.patient.findFirst({
    where: {
      OR: [
        { mrn: search.toUpperCase() },
        ...(user ? [{ userId: user.id }] : []),
        ...(UUID.test(search) ? [{ id: search }] : []),
      ],
    },
    select: { id: true },
  });
  return {
    OR: [
      ...(user ? [{ actorUserId: user.id }] : []),
      ...(patient ? [{ patientId: patient.id }] : []),
    ],
  };
}

/**
 * Who did what, the newest first. Only what the log itself holds: no medical data is in there (AUDIT-02),
 * and a patient is an MRN here, because an admin has no reason to know whose file it was.
 */
export async function listAuditLog({
  group,
  action,
  search,
  from,
  to,
  cursor,
  limit,
}: AuditLogInput) {
  const people = search ? await findPeople(search) : {};
  if (people.OR?.length === 0) return { items: [], nextCursor: null };
  const actions = AUDIT_GROUPS[group];
  const rows = await db.auditLog.findMany({
    where: {
      AND: [
        people,
        { action: action ?? (actions && { in: [...actions] }) },
        // Each bound also tells the database which months it can skip.
        from ? { createdAt: { gte: fromCairoLocal(from, "00:00") } } : {},
        to
          ? { createdAt: { lt: fromCairoLocal(addDays(to, 1), "00:00") } }
          : {},
        cursor ? { createdAt: { lt: new Date(cursor) } } : {},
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
      patientId: true,
      resourceType: true,
      ip: true,
      metadata: true,
    },
  });
  const items = rows.slice(0, limit);
  const ids = (key: "actorUserId" | "patientId") => [
    ...new Set(items.flatMap((item) => item[key] ?? [])),
  ];
  // The log has no relations, so nothing can stop an entry from being written.
  const [actors, patients] = await Promise.all([
    db.user.findMany({
      where: { id: { in: ids("actorUserId") } },
      select: { id: true, name: true },
    }),
    db.patient.findMany({
      where: { id: { in: ids("patientId") } },
      select: { id: true, mrn: true },
    }),
  ]);
  const names = new Map(actors.map(({ id, name }) => [id, name]));
  const mrns = new Map(patients.map(({ id, mrn }) => [id, mrn]));
  return {
    items: items.map(({ actorUserId, patientId, metadata, ...entry }) => ({
      ...entry,
      actorName: names.get(actorUserId ?? "") ?? null,
      /** Someone was signed in, also when that account is gone by now. */
      wasSignedIn: actorUserId !== null,
      mrn: mrns.get(patientId ?? "") ?? null,
      wasRefused:
        typeof metadata === "object" &&
        metadata !== null &&
        "allowed" in metadata &&
        metadata.allowed === false,
    })),
    nextCursor:
      rows.length > limit ? items.at(-1)!.createdAt.toISOString() : null,
  };
}

export const countOpenIncidents = () =>
  db.breakGlassAccess.count({ where: { reviewStatus: "PENDING_REVIEW" } });

/** Emergency cards that were opened without the patient's consent (AUDIT-09). */
export async function listIncidents({ isOpen, ...page }: IncidentsInput) {
  const rows = await db.breakGlassAccess.findMany({
    ...pageArgs(page),
    where: {
      reviewStatus: isOpen ? "PENDING_REVIEW" : { not: "PENDING_REVIEW" },
    },
    orderBy: { id: "desc" },
    select: {
      id: true,
      accessorName: true,
      accessorLicense: true,
      method: true,
      reason: true,
      startedAt: true,
      expiresAt: true,
      ip: true,
      reviewStatus: true,
      reviewedAt: true,
      reviewNotes: true,
      patient: { select: { mrn: true } },
      accessor: {
        select: { name: true, doctor: { select: { licenseNumber: true } } },
      },
      reviewedBy: { select: { name: true } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(
      ({
        patient,
        accessor,
        accessorName,
        accessorLicense,
        reviewedBy,
        ...incident
      }) => ({
        ...incident,
        mrn: patient.mrn,
        name: accessor?.name ?? accessorName,
        license: accessor?.doctor?.licenseNumber ?? accessorLicense,
        reviewedByName: reviewedBy?.name ?? null,
      }),
    ),
    nextCursor,
  };
}

export async function reviewIncident(
  actor: Actor,
  { incidentId, verdict, note }: IncidentReview,
) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.breakGlassAccess.updateMany({
      where: { id: incidentId, reviewStatus: "PENDING_REVIEW" },
      data: {
        reviewStatus: verdict,
        reviewedById: actor.actorUserId,
        reviewedAt: new Date(),
        reviewNotes: note,
      },
    });
    const incident = await tx.breakGlassAccess.findUnique({
      where: { id: incidentId },
      select: { patientId: true },
    });
    if (!incident)
      throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
    // Another admin was faster. What they wrote stays.
    if (!count)
      throw new TRPCError({ code: "CONFLICT", message: "ALREADY_REVIEWED" });
    await writeAudit(
      {
        ...actor,
        action: "BREAK_GLASS_REVIEWED",
        patientId: incident.patientId,
        resourceType: "break_glass_access",
        resourceId: incidentId,
      },
      tx,
    );
  });
}
