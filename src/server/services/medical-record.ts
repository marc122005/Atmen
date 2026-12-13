import "server-only";

import { TRPCError } from "@trpc/server";

import { fromCairoLocal, nextDate } from "~/lib/time";
import type { NewRecord, RecordListInput } from "~/schemas/medical-record";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { decrypt } from "~/server/lib/encryption";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { assertConsent } from "~/server/services/consent";
import type { Prisma } from "../../../generated/prisma/client";
import type { RecordScope } from "../../../generated/prisma/enums";

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

const startOfDay = (date: string) => fromCairoLocal(date, "00:00");

/** Who wrote a record and where. Both empty when the patient added it. */
const AUTHOR = {
  doctor: { select: { user: { select: { name: true } } } },
  clinic: { select: { nameAr: true, nameEn: true } },
} satisfies Prisma.MedicalRecordSelect;

const IS_READABLE_FILE = { status: "READY", deletedAt: null } as const;

/** In a search, "%" and "_" mean themselves. Prisma leaves them as "anything" (LIKE). */
const containing = (search: string) =>
  ({
    contains: search.replace(/[\\%_]/g, "\\$&"),
    mode: "insensitive",
  }) as const;

/** The patient's own timeline, newest first. Only the version of each record that counts now. */
export async function listOwnRecords(
  { actorUserId }: Actor,
  { types, dates, search, ...page }: RecordListInput,
) {
  if (!actorUserId) throw notFound();
  const text = search ? containing(search) : null;
  const rows = await db.medicalRecord.findMany({
    ...pageArgs(page),
    where: {
      patient: { userId: actorUserId },
      status: "ACTIVE",
      ...(types && { type: { in: types } }),
      occurredAt: {
        ...(dates?.from && { gte: startOfDay(dates.from) }),
        ...(dates?.to && { lt: startOfDay(nextDate(dates.to)) }),
      },
      ...(text && {
        OR: [
          { title: text },
          { summary: text },
          { clinicalNote: { noteText: text } },
          { labReport: { labName: text } },
          { doctor: { user: { name: text } } },
          { clinic: { OR: [{ nameAr: text }, { nameEn: text }] } },
        ],
      }),
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      type: true,
      title: true,
      occurredAt: true,
      ...AUTHOR,
      labReport: { select: { labName: true } },
      labResults: { select: { flag: true } },
      diagnosis: { select: { clinicalStatus: true } },
      allergy: { select: { severity: true } },
      medication: { select: { isActive: true } },
      _count: { select: { files: { where: { file: IS_READABLE_FILE } } } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(
      ({
        doctor,
        labReport,
        labResults,
        diagnosis,
        allergy,
        medication,
        _count,
        ...record
      }) => ({
        ...record,
        doctorName: doctor?.user.name ?? null,
        labName: labReport?.labName ?? null,
        /** Null when there are no results to compare, such as only a PDF. */
        isLabNormal: labResults.length
          ? labResults.every(({ flag }) => flag === "NORMAL")
          : null,
        diagnosisStatus: diagnosis?.clinicalStatus ?? null,
        allergySeverity: allergy?.severity ?? null,
        isMedicationActive: medication?.isActive ?? null,
        fileCount: _count.files,
      }),
    ),
    nextCursor,
  };
}

/** One record with its details and files. Opening it is in the audit log, also when it is refused. */
export async function getRecord(actor: Actor, recordId: string) {
  const owner = await db.medicalRecord.findUnique({
    where: { id: recordId },
    select: { patientId: true, scope: true },
  });
  if (!owner) throw notFound();
  await assertConsent({ actor, ...owner, recordId });

  const {
    doctor,
    summary,
    detailsEnc,
    clinicalNote,
    labResults,
    files,
    ...record
  } = await db.medicalRecord.findUniqueOrThrow({
    where: { id: recordId },
    select: {
      id: true,
      type: true,
      title: true,
      occurredAt: true,
      summary: true,
      detailsEnc: true,
      ...AUTHOR,
      diagnosis: {
        select: {
          clinicalStatus: true,
          severity: true,
          onsetDate: true,
          icd10Code: true,
        },
      },
      labReport: { select: { labName: true } },
      labResults: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          testName: true,
          valueNumeric: true,
          valueText: true,
          unit: true,
          refLow: true,
          refHigh: true,
          refText: true,
          flag: true,
        },
      },
      imagingStudy: {
        select: { modality: true, bodyPart: true, reportText: true },
      },
      prescription: {
        select: {
          notes: true,
          validUntil: true,
          items: {
            orderBy: { id: "asc" },
            select: {
              id: true,
              drugName: true,
              strength: true,
              dose: true,
              frequency: true,
              durationDays: true,
              instructions: true,
            },
          },
        },
      },
      allergy: { select: { category: true, severity: true, reaction: true } },
      medication: {
        select: {
          dose: true,
          frequency: true,
          startedOn: true,
          stoppedOn: true,
          isActive: true,
        },
      },
      // Never the doctor's private note (PRIV-02).
      clinicalNote: { select: { noteText: true } },
      files: {
        where: { file: IS_READABLE_FILE },
        orderBy: { fileId: "asc" },
        select: { file: { select: { id: true, originalName: true } } },
      },
    },
  });
  return {
    ...record,
    doctorName: doctor?.user.name ?? null,
    details:
      (detailsEnc ? decrypt(detailsEnc) : summary) ??
      clinicalNote?.noteText ??
      null,
    labResults: labResults.map(
      ({ valueNumeric, valueText, refLow, refHigh, ...result }) => ({
        ...result,
        value: valueNumeric?.toString() ?? valueText,
        refLow: refLow?.toString() ?? null,
        refHigh: refHigh?.toString() ?? null,
      }),
    ),
    files: files.map(({ file }) => file),
  };
}

const SCOPE_OF = {
  VISIT_NOTE: "VISITS",
  DIAGNOSIS: "DIAGNOSES",
  LAB_REPORT: "LABS",
  IMAGING: "IMAGING",
  PRESCRIPTION: "PRESCRIPTIONS",
  ALLERGY: "ALLERGIES",
  MEDICATION: "MEDICATIONS",
} as const satisfies Record<NewRecord["type"], RecordScope>;

/** The row in the table for the record's type. */
function getTypeDetails(record: NewRecord, occurredAt: Date) {
  switch (record.type) {
    case "LAB_REPORT":
      return { labReport: { create: { labName: record.labName || null } } };
    case "IMAGING":
      return { imagingStudy: { create: { modality: record.modality } } };
    case "DIAGNOSIS":
      return {
        diagnosis: {
          create: { name: record.title, clinicalStatus: record.clinicalStatus },
        },
      };
    case "PRESCRIPTION":
      return { prescription: { create: { issuedAt: occurredAt } } };
    case "MEDICATION":
      return {
        medication: {
          create: {
            drugName: record.title,
            dose: record.dose || null,
            frequency: record.frequency || null,
            startedOn: new Date(record.date),
            isActive: record.isActive,
          },
        },
      };
    case "ALLERGY":
      return {
        allergy: {
          create: {
            allergen: record.title,
            category: record.category,
            severity: record.severity,
            reaction: record.reaction || null,
          },
        },
      };
    case "VISIT_NOTE":
      return { clinicalNote: { create: { noteText: record.details || null } } };
  }
}

/** Patients can add to their own file. Nobody can change it afterwards (DATA-06). */
export async function addOwnRecord(actor: Actor, record: NewRecord) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  const { type, title, date, details, fileIds } = record;
  const scope = SCOPE_OF[type];
  const occurredAt = startOfDay(date);

  return db.$transaction(async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { userId: actorUserId },
      select: { id: true },
    });
    if (!patient) throw notFound();
    const patientId = patient.id;
    // Their own uploads that are not part of another record: sharing this one would share those too.
    const usable = await tx.file.count({
      where: {
        ...IS_READABLE_FILE,
        id: { in: fileIds },
        patientId,
        ownerUserId: actorUserId,
        bucket: "records",
        records: { none: {} },
      },
    });
    if (usable !== fileIds.length) throw notFound();

    const { id } = await tx.medicalRecord.create({
      data: {
        patientId,
        createdById: actorUserId,
        type,
        scope,
        occurredAt,
        title,
        // A note's text is in its own table.
        summary: type === "VISIT_NOTE" ? null : details || null,
        source: "PATIENT_UPLOAD",
        ...getTypeDetails(record, occurredAt),
        files: { create: fileIds.map((fileId) => ({ fileId })) },
      },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "RECORD_CREATED",
        patientId,
        resourceType: "medical_record",
        resourceId: id,
        metadata: { scopes: [scope] },
      },
      tx,
    );
    return { id };
  });
}
