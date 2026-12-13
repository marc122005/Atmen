import "server-only";

import { TRPCError } from "@trpc/server";

import { fromCairoLocal, nextDate } from "~/lib/time";
import {
  type AddRecord,
  type NewRecord,
  type RecordListInput,
  SCOPE_OF,
} from "~/schemas/medical-record";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { decrypt, encrypt } from "~/server/lib/encryption";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { assertConsent } from "~/server/services/consent";
import {
  hasFamilyAccess,
  openFamilyFile,
} from "~/server/services/family-access";
import type { Prisma } from "../../../generated/prisma/client";
import type {
  RecordScope,
  RecordSensitivity,
  UserRole,
} from "../../../generated/prisma/enums";

export const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

export const startOfDay = (date: string) => fromCairoLocal(date, "00:00");

/** Who wrote a record and where. Both empty when the patient added it. */
const AUTHOR = {
  doctor: { select: { user: { select: { name: true } } } },
  clinic: { select: { nameAr: true, nameEn: true } },
} satisfies Prisma.MedicalRecordSelect;

const IS_READABLE_FILE = { status: "READY", deletedAt: null } as const;

/** In a search, "%" and "_" mean themselves. Prisma leaves them as "anything" (LIKE). */
export const containing = (search: string) =>
  ({
    contains: search.replace(/[\\%_]/g, "\\$&"),
    mode: "insensitive",
  }) as const;

/** The timeline of a file, newest first. Only the version of each record that counts now. */
export async function listRecords(
  actor: Actor,
  { patientId, types, dates, search, ...page }: RecordListInput,
) {
  const { records } = await openFamilyFile(actor, patientId, "VIEW");
  return findRecords(actor, records, { types, dates, search, ...page });
}

/** Only what `allowed` lets through, so check first what that is. */
export async function findRecords(
  actor: Actor,
  allowed: Prisma.MedicalRecordWhereInput,
  { types, dates, search, ...page }: Omit<RecordListInput, "patientId">,
) {
  const text = search ? containing(search) : null;
  const rows = await db.medicalRecord.findMany({
    ...pageArgs(page),
    where: {
      ...allowed,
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
      createdById: true,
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
        createdById,
        ...record
      }) => ({
        ...record,
        isAddedByViewer: createdById === actor.actorUserId,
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

/** Everything about a record that its patient may read. */
export const RECORD_DETAILS = {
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
} satisfies Prisma.MedicalRecordSelect;

export function toRecordDetails({
  doctor,
  summary,
  detailsEnc,
  clinicalNote,
  labResults,
  files,
  ...record
}: Prisma.MedicalRecordGetPayload<{ select: typeof RECORD_DETAILS }>) {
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
export type RecordDetails = ReturnType<typeof toRecordDetails>;

/**
 * Why a record is wrong can say as much as the record itself, so for a RESTRICTED one it is encrypted
 * too (PRIV-02).
 */
export const sealReason = (sensitivity: RecordSensitivity, reason: string) =>
  sensitivity === "RESTRICTED" ? encrypt(reason) : reason;
export const readReason = (sensitivity: RecordSensitivity, reason: string) =>
  sensitivity === "RESTRICTED" ? decrypt(reason) : reason;

/** What patients or their family added, also when the AI read it from their file. */
export const isFromFamily = (record: {
  createdBy: { role: UserRole };
  doctorId: string | null;
}) => record.createdBy.role === "PATIENT" && record.doctorId === null;

/** Whether someone may correct a record: the patient, or a relative who manages their file. */
export async function canManageRecord(
  { actorUserId }: Actor,
  record: {
    id: string;
    patientId: string;
    scope: RecordScope;
    patient: { userId: string | null };
  },
  tx?: Transaction,
) {
  if (!actorUserId) return false;
  if (record.patient.userId === actorUserId) return true;
  const { id: recordId, patientId, scope } = record;
  const part = { patientId, scope, recordId, need: "MANAGE" } as const;
  return hasFamilyAccess(actorUserId, part, tx);
}

/** Only for the doctor who wrote it, never for the patient or another doctor (PRIV-02). */
async function readPrivateNote(
  { actorUserId, actorRole }: Actor,
  recordId: string,
) {
  if (!actorUserId || actorRole !== "DOCTOR") return null;
  const note = await db.clinicalNote.findFirst({
    where: { recordId, record: { doctor: { userId: actorUserId } } },
    select: { privateNoteEnc: true },
  });
  return note?.privateNoteEnc ? decrypt(note.privateNoteEnc) : null;
}

/** One version of a record with its details and files. Opening it is in the audit log, also when it is refused. */
export async function getRecord(actor: Actor, recordId: string) {
  const owner = await db.medicalRecord.findUnique({
    where: { id: recordId },
    select: { patientId: true, scope: true },
  });
  if (!owner) throw notFound();
  await assertConsent({ actor, ...owner, recordId });

  const {
    status,
    sensitivity,
    createdAt,
    createdBy,
    doctorId,
    patient,
    supersedes,
    amendmentReason,
    amendmentRequests: [request],
    ...details
  } = await db.medicalRecord.findUniqueOrThrow({
    where: { id: recordId },
    select: {
      ...RECORD_DETAILS,
      status: true,
      sensitivity: true,
      createdAt: true,
      createdBy: { select: { role: true } },
      doctorId: true,
      patient: { select: { userId: true } },
      amendmentReason: true,
      supersedes: { select: { id: true, deletedAt: true } },
      amendmentRequests: {
        orderBy: { id: "desc" },
        take: 1,
        select: { status: true, reason: true, createdAt: true },
      },
    },
  });
  const isCurrent = status === "ACTIVE";
  const privateNote = await readPrivateNote(actor, recordId);
  const canAsk =
    actor.actorRole === "PATIENT" &&
    isCurrent &&
    request?.status !== "OPEN" &&
    (await canManageRecord(actor, { ...owner, id: recordId, patient }));
  return {
    ...toRecordDetails(details),
    // Not even the name of it for anyone else.
    ...(privateNote && { privateNote }),
    isCurrent,
    /** Empty for a first version. */
    correction: amendmentReason
      ? { reason: readReason(sensitivity, amendmentReason), createdAt }
      : null,
    previousId: supersedes && !supersedes.deletedAt ? supersedes.id : null,
    /** The last time the patient asked for a correction of this version. */
    request:
      actor.actorRole === "PATIENT" && request
        ? { ...request, reason: readReason(sensitivity, request.reason) }
        : null,
    /** Patients correct what they or their family wrote. For the rest they ask the doctor who wrote it. */
    canCorrect: !canAsk
      ? null
      : isFromFamily({ createdBy, doctorId })
        ? ("directly" as const)
        : doctorId
          ? ("by-asking" as const)
          : null,
  };
}

/** What a correction takes over from the older version, because the form doesn't ask for it. */
export const KEPT_DETAILS = {
  title: true,
  occurredAt: true,
  diagnosis: {
    select: { name: true, icd10Code: true, severity: true, onsetDate: true },
  },
  labReport: { select: { collectedAt: true, reportedAt: true } },
  imagingStudy: {
    select: { bodyPart: true, studyUid: true, reportText: true },
  },
  prescription: {
    select: {
      prescriberDoctorId: true,
      issuedAt: true,
      validUntil: true,
      notes: true,
      items: {
        orderBy: { id: "asc" },
        select: {
          drugName: true,
          strength: true,
          form: true,
          dose: true,
          route: true,
          frequency: true,
          durationDays: true,
          instructions: true,
        },
      },
    },
  },
  allergy: { select: { allergen: true, isActive: true } },
  medication: {
    select: {
      drugName: true,
      startedOn: true,
      stoppedOn: true,
      prescriptionItemId: true,
    },
  },
  clinicalNote: { select: { noteText: true, privateNoteEnc: true } },
} satisfies Prisma.MedicalRecordSelect;
type KeptDetails = Prisma.MedicalRecordGetPayload<{
  select: typeof KEPT_DETAILS;
}>;

/** The row in the table for the record's type. `old` is the version that this one corrects. */
export function getTypeDetails(
  record: NewRecord,
  occurredAt: Date,
  old?: KeptDetails,
) {
  const { title } = record;
  // A doctor's title can say more than the name, such as "Penicillin: skin rash".
  const keepsTitle = old?.title === title;
  const keepsDate = old?.occurredAt.getTime() === occurredAt.getTime();
  switch (record.type) {
    case "LAB_REPORT":
      return {
        labReport: {
          create: { ...old?.labReport, labName: record.labName || null },
        },
      };
    case "IMAGING":
      return {
        imagingStudy: {
          create: { ...old?.imagingStudy, modality: record.modality },
        },
      };
    case "DIAGNOSIS":
      return {
        diagnosis: {
          create: {
            ...old?.diagnosis,
            // The code is for the diagnosis it was, not for another one.
            ...(!keepsTitle && { icd10Code: null }),
            name: (keepsTitle ? old.diagnosis?.name : null) ?? title,
            clinicalStatus: record.clinicalStatus,
          },
        },
      };
    case "PRESCRIPTION": {
      const { items = [], ...prescription } = old?.prescription ?? {};
      return {
        prescription: {
          create: {
            issuedAt: occurredAt,
            ...prescription,
            ...(!keepsDate && { issuedAt: occurredAt }),
            items: { create: items },
          },
        },
      };
    }
    case "MEDICATION":
      return {
        medication: {
          create: {
            prescriptionItemId: old?.medication?.prescriptionItemId,
            drugName: (keepsTitle ? old.medication?.drugName : null) ?? title,
            dose: record.dose || null,
            frequency: record.frequency || null,
            startedOn:
              (keepsDate ? old?.medication?.startedOn : null) ??
              new Date(record.date),
            stoppedOn: record.isActive ? null : old?.medication?.stoppedOn,
            isActive: record.isActive,
          },
        },
      };
    case "ALLERGY":
      return {
        allergy: {
          create: {
            isActive: old?.allergy?.isActive,
            allergen: (keepsTitle ? old.allergy?.allergen : null) ?? title,
            category: record.category,
            severity: record.severity,
            reaction: record.reaction || null,
          },
        },
      };
    case "VISIT_NOTE":
      return {
        clinicalNote: {
          create: {
            noteText: record.details || null,
            privateNoteEnc: old?.clinicalNote?.privateNoteEnc,
          },
        },
      };
  }
}

/**
 * Puts files in someone's medical file. Only the uploads of whoever is saving, when they are not part of
 * another record: sharing this one would share those too. A correction can also keep the files of the
 * version it corrects.
 */
export async function takeFiles(
  tx: Transaction,
  fileIds: string[],
  patientId: string,
  { ownerUserId, correctedId }: { ownerUserId: string; correctedId?: string },
) {
  const usable = await tx.file.count({
    where: {
      ...IS_READABLE_FILE,
      id: { in: fileIds },
      bucket: "records",
      OR: [
        { ownerUserId, records: { none: {} } },
        ...(correctedId
          ? [{ patientId, records: { some: { recordId: correctedId } } }]
          : []),
      ],
    },
  });
  if (usable !== fileIds.length) throw notFound();
  // An upload starts in the file of whoever did it. A parent can do it for their child.
  await tx.file.updateMany({
    where: { id: { in: fileIds }, patientId: { not: patientId } },
    data: { patientId },
  });
}

/** Patients can add to a file they manage. Nobody can change it afterwards (DATA-06). */
export async function addRecord(
  actor: Actor,
  { patientId: forPatientId, record }: AddRecord,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  const { type, title, date, details, fileIds } = record;
  const scope = SCOPE_OF[type];
  const occurredAt = startOfDay(date);
  const { patientId, scopes } = await openFamilyFile(
    actor,
    forPatientId,
    "MANAGE",
  );
  if (scopes && !scopes.includes(scope)) throw notFound();

  return db.$transaction(async (tx) => {
    await takeFiles(tx, fileIds, patientId, {
      ownerUserId: actorUserId,
    });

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
