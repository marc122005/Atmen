import "server-only";

import { createHash } from "node:crypto";

import * as Sentry from "@sentry/nextjs";
import { z } from "zod";

import { db } from "~/server/db";
import { logger } from "~/server/lib/logger";
import type { AuditLog } from "../../../generated/prisma/client";
import { RecordScope, UserRole } from "../../../generated/prisma/enums";

/**
 * The only details an entry may have besides its columns. Every value is a fixed choice or a number, never
 * free text, so medical text can't get in (AUDIT-02). Keep it that way when adding a key.
 */
const metadataSchema = z.strictObject({
  /** Which parts of the file were opened or shared. */
  scopes: z.array(z.enum(RecordScope)).optional(),
  /** False when access was refused. */
  allowed: z.boolean().optional(),
  /** How long a consent was given for. */
  durationDays: z.int().positive().optional(),
  previousRole: z.enum(UserRole).optional(),
  newRole: z.enum(UserRole).optional(),
});
export type AuditMetadata = z.infer<typeof metadataSchema>;

/** Of an entry that is already saved. */
export const readAuditMetadata = (metadata: unknown): AuditMetadata =>
  metadataSchema.parse(metadata ?? {});

/** Null means unknown: a failed login may have no user. Required, so nobody forgets them by accident. */
type AuditEntry = Pick<
  AuditLog,
  "actorUserId" | "actorRole" | "action" | "resourceType" | "ip" | "userAgent"
> &
  Partial<Pick<AuditLog, "patientId" | "resourceId">> & {
    metadata?: AuditMetadata;
  };

/** Who is doing something, and from where. Procedures have it as `ctx.actor`. */
export type Actor = Pick<
  AuditEntry,
  "actorUserId" | "actorRole" | "ip" | "userAgent"
>;

export type Transaction = Omit<
  typeof db,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

/** Any fixed number, as long as no other lock uses it. */
const CHAIN_LOCK = 1_905;

/**
 * Adds one entry to the audit log. If it throws, the action must not go ahead: let the error through.
 *
 * Pass the transaction when the action changes something, so both are saved or neither (DATA-18), and
 * call this last in it. Entries are written one at a time, so others wait until the transaction ends.
 */
export async function writeAudit(
  entry: AuditEntry,
  tx?: Transaction,
): Promise<void> {
  const metadata = metadataSchema.parse(entry.metadata ?? {});
  if (tx) return addToChain(tx, entry, metadata);
  await db.$transaction((ownTx) => addToChain(ownTx, entry, metadata));
}

async function addToChain(
  tx: Transaction,
  entry: AuditEntry,
  metadata: AuditMetadata,
) {
  // Held until the transaction ends. Otherwise two entries could continue from the same one.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CHAIN_LOCK})`;

  // The database's clock, because servers can disagree. Always later than the last entry, so the order
  // is certain. `host` writes an IP the way it will be read back.
  const [next] = await tx.$queryRaw<
    [{ prevHash: string | null; createdAt: Date; ip: string | null }]
  >`
    SELECT
      last.hash AS "prevHash",
      greatest(
        date_trunc('milliseconds', clock_timestamp()),
        last.created_at + interval '1 millisecond'
      ) AS "createdAt",
      host(${entry.ip}::inet) AS ip
    FROM (SELECT) AS always_one_row
    LEFT JOIN (
      SELECT hash, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 1
    ) AS last ON true`;

  const row = {
    ...next,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    patientId: entry.patientId ?? null,
    clinicId: null,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId ?? null,
    userAgent: entry.userAgent,
    metadata,
  };
  await tx.auditLog.create({
    data: { ...row, hash: hashAuditEntry(row) },
    select: { id: true },
  });
}

/**
 * The hash of an entry and of the one before it (AUDIT-05). Changing or removing an entry breaks every
 * hash after it, so doing this again for each row shows where someone tampered with the log.
 */
export function hashAuditEntry(entry: Omit<AuditLog, "id" | "hash">) {
  const content = [
    entry.prevHash,
    entry.createdAt.toISOString(),
    entry.actorUserId,
    entry.actorRole,
    entry.action,
    entry.patientId,
    entry.clinicId,
    entry.resourceType,
    entry.resourceId,
    entry.ip,
    entry.userAgent,
    // Postgres does not keep the order of the keys.
    Object.entries(entry.metadata ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
  ];
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

/**
 * The monthly job (JOB-04): makes sure the next two months have their own table. Safe to run again.
 * Two, so one missed run does no harm.
 */
export async function createNextAuditPartition() {
  // Entries only end up there when their month has no table, so an earlier run was missed.
  const [{ isUsed }] = await db.$queryRaw<[{ isUsed: boolean }]>`
    SELECT EXISTS (SELECT FROM audit_logs_default) AS "isUsed"`;
  if (isUsed) {
    const error = new Error("audit_logs_default is not empty");
    logger.error({ err: error }, "audit log entries are in the fallback table");
    Sentry.captureException(error);
  }

  await db.$executeRaw`
    SELECT create_audit_log_partition(
      (date_trunc('month', now() AT TIME ZONE 'UTC') + n * interval '1 month')::date
    )
    FROM generate_series(1, 2) AS n`;
}
