import "server-only";

import { TRPCError } from "@trpc/server";

import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import type { Prisma } from "../../../generated/prisma/client";
import type { ProxyAccess, RecordScope } from "../../../generated/prisma/enums";

/** Reading, or also adding and correcting. */
type Need = Exclude<ProxyAccess, "NONE">;

/** The link through which someone may open a relative's file right now. */
const openLink = (
  actorUserId: string,
  patientId: string,
  need: Need,
  scope?: RecordScope,
) =>
  ({
    patientId,
    // Nobody opens the file of a closed account (PRIV-07).
    patient: { lockedAt: null },
    relative: { userId: actorUserId },
    status: "ACTIVE",
    proxyAccess: need === "VIEW" ? { in: ["VIEW", "MANAGE"] } : "MANAGE",
    ...(scope && { proxyScopes: { has: scope } }),
  }) satisfies Prisma.FamilyLinkWhereInput;

/** Records a relative can never see, whatever was shared with them. */
const VISIBLE_TO_FAMILY = {
  sensitivity: "NORMAL",
  scope: { not: "MENTAL_HEALTH" },
} as const satisfies Prisma.MedicalRecordWhereInput;

/** Whether a relative may open this part of a file, or this one record in it. */
export async function hasFamilyAccess(
  actorUserId: string,
  {
    patientId,
    scope,
    recordId,
    need,
  }: {
    patientId: string;
    scope: RecordScope;
    recordId?: string;
    need: Need;
  },
  tx: Transaction = db,
) {
  if (scope === "MENTAL_HEALTH") return false;
  const links = await tx.familyLink.count({
    where: openLink(actorUserId, patientId, need, scope),
  });
  if (!links) return false;
  if (!recordId) return true;
  const visible = { ...VISIBLE_TO_FAMILY, id: recordId, patientId };
  return (await tx.medicalRecord.count({ where: visible })) > 0;
}

export type OpenedFile = {
  patientId: string;
  isOwn: boolean;
  /** Put this in every query for records: a relative only sees what was shared. */
  records: Prisma.MedicalRecordWhereInput;
  /** Null for all of them. */
  scopes: RecordScope[] | null;
};

/**
 * Whose file someone works with: their own when `patientId` is left out, or that of a relative who let
 * them. Opening a relative's file is in the audit log, also when it is refused (AUDIT-01).
 */
export async function openFamilyFile(
  actor: Actor,
  patientId: string | undefined,
  need: Need,
): Promise<OpenedFile> {
  const notFound = new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
  const { actorUserId } = actor;
  if (!actorUserId || actor.actorRole !== "PATIENT") throw notFound;
  const own = await db.patient.findUnique({
    where: { userId: actorUserId },
    select: { id: true },
  });
  if (!own) throw notFound;
  if (!patientId || patientId === own.id)
    return {
      patientId: own.id,
      isOwn: true,
      records: { patientId: own.id },
      scopes: null,
    };

  const link = await db.familyLink.findFirst({
    where: openLink(actorUserId, patientId, need),
    select: { proxyScopes: true },
  });
  const scopes = (link?.proxyScopes ?? []).filter(
    (scope) => scope !== "MENTAL_HEALTH",
  );
  await writeAudit({
    ...actor,
    action: "RECORD_VIEWED",
    patientId,
    resourceType: "patient",
    resourceId: patientId,
    metadata: { scopes, allowed: link !== null },
  });
  if (!link) throw notFound;
  return {
    patientId,
    isOwn: false,
    records: { ...VISIBLE_TO_FAMILY, patientId, scope: { in: scopes } },
    scopes,
  };
}
