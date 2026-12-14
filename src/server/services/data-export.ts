import "server-only";

import type { Locale } from "~/i18n/config";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { decrypt } from "~/server/lib/encryption";
import { renderRecordsPdf } from "~/server/pdf/records";
import { listAccessLog } from "~/server/services/access";
import { loadCard } from "~/server/services/emergency-card";
import {
  notFound,
  readReason,
  RECORD_DETAILS,
  toRecordDetails,
} from "~/server/services/medical-record";
import { maskNationalId } from "~/server/services/patient-profile";

const LOG_PAGE = 500;

const CLINIC = { select: { nameAr: true, nameEn: true } } as const;
const DOCTOR = { select: { user: { select: { name: true } } } } as const;

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Where a file goes in the zip. The number keeps two files with the same name apart, and a name can't
 * hold a folder or anything that Windows refuses.
 */
export function getExportPath(
  index: number,
  { originalName, mimeType }: { originalName: string | null; mimeType: string },
) {
  const name = (originalName ?? "")
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .slice(0, 80)
    .trim();
  const number = String(index + 1).padStart(3, "0");
  return `files/${[number, name].filter(Boolean).join("-")}.${EXTENSIONS[mimeType] ?? "bin"}`;
}

async function getWholeAccessLog(actor: Actor) {
  const entries = [];
  let cursor: Date | null | undefined;
  do {
    const page = await listAccessLog(actor, { cursor, limit: LOG_PAGE });
    entries.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return entries;
}

/**
 * Everything Atmen knows about the patient who asks (PRIV-07): as JSON for other programs, the current
 * records as a PDF for people, and the list of their files. The browser gets each file with its own link
 * and puts it all in one zip, so files of any size work. Left out, like on
 * every page: most of the national ID, and that a doctor wrote a private note (PRIV-02).
 */
export async function exportEverything(actor: Actor, locale: Locale) {
  const userId = actor.actorUserId;
  if (!userId || actor.actorRole !== "PATIENT") throw notFound();
  const patient = await db.patient.findUnique({
    where: { userId },
    select: {
      id: true,
      mrn: true,
      fullName: true,
      dateOfBirth: true,
      sex: true,
      bloodType: true,
      governorate: true,
      nationalIdEnc: true,
      phoneEnc: true,
      user: {
        select: { name: true, email: true, locale: true, createdAt: true },
      },
      medicalRecords: {
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        select: {
          ...RECORD_DETAILS,
          scope: true,
          status: true,
          sensitivity: true,
          source: true,
          createdAt: true,
          supersedesId: true,
          amendmentReason: true,
          amendmentRequests: {
            orderBy: { id: "asc" },
            select: { status: true, reason: true, createdAt: true },
          },
        },
      },
      familyHistoryEntries: {
        orderBy: { id: "asc" },
        select: { relationship: true, conditionName: true, notes: true },
      },
      familyLinks: {
        where: { status: { not: "REVOKED" } },
        orderBy: { id: "asc" },
        select: {
          relationship: true,
          status: true,
          proxyAccess: true,
          proxyScopes: true,
          relative: { select: { fullName: true } },
        },
      },
      appointments: {
        orderBy: { startsAt: "desc" },
        select: {
          startsAt: true,
          status: true,
          visitType: true,
          reason: true,
          urgency: true,
          feePiasters: true,
          cancelReason: true,
          doctor: DOCTOR,
          clinic: CLINIC,
        },
      },
      reviews: {
        orderBy: { id: "desc" },
        select: {
          rating: true,
          comment: true,
          createdAt: true,
          doctor: DOCTOR,
        },
      },
      invoices: {
        where: { status: { not: "DRAFT" } },
        orderBy: { id: "desc" },
        select: {
          number: true,
          status: true,
          totalPiasters: true,
          paidPiasters: true,
          currency: true,
          issuedAt: true,
          clinic: CLINIC,
        },
      },
      consents: {
        orderBy: { requestedAt: "desc" },
        select: {
          status: true,
          scopes: true,
          purpose: true,
          requestedAt: true,
          startsAt: true,
          expiresAt: true,
          revokedAt: true,
          granteeDoctor: DOCTOR,
          granteeClinic: CLINIC,
        },
      },
    },
  });
  if (!patient?.user) throw notFound();

  const [{ card }, accessLog, storedFiles] = await Promise.all([
    loadCard({ userId }),
    getWholeAccessLog(actor),
    db.file.findMany({
      where: {
        status: "READY",
        deletedAt: null,
        OR: [
          { patientId: patient.id },
          { ownerUserId: userId, purpose: "AVATAR" },
        ],
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        createdAt: true,
      },
    }),
  ]);
  const files = storedFiles.map((file, index) => ({
    ...file,
    path: getExportPath(index, file),
  }));
  const records = patient.medicalRecords.map(
    ({ amendmentReason, amendmentRequests, ...record }) => ({
      ...toRecordDetails(record),
      scope: record.scope,
      status: record.status,
      sensitivity: record.sensitivity,
      source: record.source,
      createdAt: record.createdAt,
      supersedesId: record.supersedesId,
      correctionReason:
        amendmentReason && readReason(record.sensitivity, amendmentReason),
      correctionRequests: amendmentRequests.map((request) => ({
        ...request,
        reason: readReason(record.sensitivity, request.reason),
      })),
    }),
  );
  const { url: _, ...cardProfile } = card.profile ?? { url: null };
  const { allergies, medicines, contacts } = card;
  const now = new Date();
  const data = {
    exportedAt: now,
    account: patient.user,
    person: {
      mrn: patient.mrn,
      fullName: patient.fullName,
      dateOfBirth: patient.dateOfBirth.toISOString().slice(0, 10),
      sex: patient.sex,
      bloodType: patient.bloodType,
      governorate: patient.governorate,
      phone: patient.phoneEnc && decrypt(patient.phoneEnc),
      nationalId:
        patient.nationalIdEnc && maskNationalId(decrypt(patient.nationalIdEnc)),
    },
    records,
    emergencyCard: card.profile && {
      ...cardProfile,
      allergies,
      medicines,
      contacts,
    },
    familyHistory: patient.familyHistoryEntries,
    family: patient.familyLinks,
    visits: patient.appointments,
    reviews: patient.reviews,
    invoices: patient.invoices,
    sharing: patient.consents,
    accessLog,
    files,
  };
  const pdf = await renderRecordsPdf(
    patient,
    records.filter(({ status }) => status === "ACTIVE"),
    locale,
    now,
  );
  // If this throws, nobody gets anything (AUDIT-01).
  await writeAudit({
    ...actor,
    action: "RECORD_EXPORTED",
    patientId: patient.id,
    resourceType: "patient",
    resourceId: patient.id,
    metadata: { scopes: [...new Set(records.map(({ scope }) => scope))] },
  });
  return {
    json: JSON.stringify(data, null, 2),
    pdf: pdf.toString("base64"),
    files: files.map(({ id, path }) => ({ id, path })),
  };
}
