import "server-only";

import { TRPCError } from "@trpc/server";

import { toCairo } from "~/lib/time";
import type {
  Correction,
  CorrectionAnswer,
  CorrectionRequest,
  NewRecord,
} from "~/schemas/medical-record";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { assertConsent } from "~/server/services/consent";
import {
  canManageRecord,
  getTypeDetails,
  isFromFamily,
  KEPT_DETAILS,
  notFound,
  readReason,
  sealReason,
  startOfDay,
  takeFiles,
} from "~/server/services/medical-record";

/**
 * A saved record is never edited. Its correction is a new version, and the old one stays readable
 * (DATA-06). Patients correct what they or their family added. What a doctor wrote, only that doctor corrects,
 * after the patient asks for it.
 */

/** The version that counts now, held until the transaction ends, so it is only corrected once. */
async function lockCurrent(tx: Transaction, recordId: string) {
  await tx.$executeRaw`SELECT 1 FROM medical_records WHERE id = ${recordId}::uuid FOR UPDATE`;
  const record = await tx.medicalRecord.findUnique({
    where: { id: recordId, status: "ACTIVE" },
    select: {
      ...KEPT_DETAILS,
      id: true,
      patientId: true,
      type: true,
      scope: true,
      source: true,
      sensitivity: true,
      summary: true,
      doctorId: true,
      clinicId: true,
      appointmentId: true,
      createdBy: { select: { role: true } },
      patient: { select: { userId: true } },
      labResults: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        omit: { id: true, labReportId: true, createdAt: true, updatedAt: true },
      },
    },
  });
  if (!record) throw notFound();
  return record;
}
type CurrentRecord = Awaited<ReturnType<typeof lockCurrent>>;

async function saveNewVersion(
  tx: Transaction,
  actor: Actor & { actorUserId: string },
  old: CurrentRecord,
  record: NewRecord,
  reason: string,
) {
  const { type, title, date, fileIds } = record;
  if (type !== old.type)
    throw new TRPCError({ code: "BAD_REQUEST", message: "WRONG_TYPE" });
  const { patientId, scope, source, sensitivity } = old;
  await takeFiles(tx, fileIds, patientId, {
    ownerUserId: actor.actorUserId,
    correctedId: old.id,
  });

  // The form only knows the day, so the time of a visit stays.
  const occurredAt =
    toCairo(old.occurredAt).date === date ? old.occurredAt : startOfDay(date);
  const details = record.details || null;
  const isRestricted = sensitivity === "RESTRICTED";
  // A note's text is in its own table, unless the older version had it here.
  const isInSummary = type !== "VISIT_NOTE" || old.summary !== null;
  const typeDetails = getTypeDetails(record, occurredAt, old);
  if (typeDetails.clinicalNote && (isRestricted || isInSummary))
    typeDetails.clinicalNote.create.noteText =
      old.clinicalNote?.noteText ?? null;

  // First, because only one version can count at a time.
  await tx.medicalRecord.update({
    where: { id: old.id },
    data: { status: "SUPERSEDED" },
    select: { id: true },
  });
  const { id } = await tx.medicalRecord.create({
    data: {
      patientId,
      createdById: actor.actorUserId,
      type,
      scope,
      source,
      sensitivity,
      occurredAt,
      title,
      summary: isInSummary && !isRestricted ? details : null,
      detailsEnc: isRestricted && details ? encrypt(details) : null,
      doctorId: old.doctorId,
      clinicId: old.clinicId,
      appointmentId: old.appointmentId,
      supersedesId: old.id,
      amendmentReason: sealReason(sensitivity, reason),
      ...typeDetails,
      files: { create: fileIds.map((fileId) => ({ fileId })) },
    },
    select: { id: true },
  });
  if (old.labResults.length)
    await tx.labResult.createMany({
      data: old.labResults.map((result) => ({ ...result, labReportId: id })),
    });
  return id;
}

const writeAmended = (
  tx: Transaction,
  actor: Actor,
  { patientId, scope }: CurrentRecord,
  resourceId: string,
) =>
  writeAudit(
    {
      ...actor,
      action: "RECORD_AMENDED",
      patientId,
      resourceType: "medical_record",
      resourceId,
      metadata: { scopes: [scope] },
    },
    tx,
  );

/** A patient, or whoever manages their file, corrects something the family added. */
export async function correctRecord(
  actor: Actor,
  { recordId, reason, record }: Correction,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  return db.$transaction(async (tx) => {
    const old = await lockCurrent(tx, recordId);
    if (!isFromFamily(old) || !(await canManageRecord(actor, old, tx)))
      throw notFound();
    const id = await saveNewVersion(
      tx,
      { ...actor, actorUserId },
      old,
      record,
      reason,
    );
    await writeAmended(tx, actor, old, id);
    return { id };
  });
}

/** A patient asks the doctor who wrote a record to correct it. One open request at a time. */
export async function requestCorrection(
  actor: Actor,
  { recordId, reason }: CorrectionRequest,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  return db.$transaction(async (tx) => {
    const record = await lockCurrent(tx, recordId);
    // Without a doctor there is nobody to answer.
    if (!record.doctorId || !(await canManageRecord(actor, record, tx)))
      throw notFound();
    const open = await tx.amendmentRequest.count({
      where: { recordId, status: "OPEN" },
    });
    if (open)
      throw new TRPCError({
        code: "CONFLICT",
        message: "CORRECTION_ALREADY_OPEN",
      });
    return tx.amendmentRequest.create({
      data: {
        recordId,
        patientId: record.patientId,
        requestedById: actorUserId,
        reason: sealReason(record.sensitivity, reason),
      },
      select: { id: true },
    });
  });
}

/**
 * The doctor who wrote the record corrects it, or refuses. Like anything else in a patient's file, this
 * needs a consent that is still active (AUTHZ-03).
 */
export async function answerCorrection(
  actor: Actor,
  { requestId, record }: CorrectionAnswer,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  const request = await db.amendmentRequest.findFirst({
    where: {
      id: requestId,
      record: { doctor: { userId: actorUserId }, deletedAt: null },
    },
    select: {
      recordId: true,
      reason: true,
      record: { select: { patientId: true, scope: true } },
    },
  });
  if (!request) throw notFound();
  const { recordId } = request;
  await assertConsent({ actor, ...request.record, recordId });

  return db.$transaction(async (tx) => {
    const old = await lockCurrent(tx, recordId);
    const answer = {
      status: record ? "ACCEPTED" : "REJECTED",
      reviewedById: actorUserId,
      reviewedAt: new Date(),
    } as const;
    // Answered already, maybe at the same moment.
    const { count } = await tx.amendmentRequest.updateMany({
      where: { id: requestId, status: "OPEN" },
      data: answer,
    });
    if (count === 0) throw notFound();
    if (!record) return { id: null };

    const id = await saveNewVersion(
      tx,
      { ...actor, actorUserId },
      old,
      record,
      readReason(old.sensitivity, request.reason),
    );
    await tx.amendmentRequest.update({
      where: { id: requestId },
      data: { resultingRecordId: id },
      select: { id: true },
    });
    await writeAmended(tx, actor, old, id);
    return { id };
  });
}
