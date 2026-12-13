import "server-only";

import type { Locale } from "~/i18n/config";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { renderRecordsPdf } from "~/server/pdf/records";
import { openFamilyFile } from "~/server/services/family-access";
import {
  RECORD_DETAILS,
  toRecordDetails,
} from "~/server/services/medical-record";

/** Everything in a timeline as one PDF, newest first (PRIV-07). Also for whoever manages the file. */
export async function exportRecords(
  actor: Actor,
  { patientId: forPatientId, locale }: { patientId?: string; locale: Locale },
): Promise<{ pdf: string }> {
  const { patientId, records } = await openFamilyFile(
    actor,
    forPatientId,
    "MANAGE",
  );
  const person = await db.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: { fullName: true, mrn: true, dateOfBirth: true },
  });
  const rows = await db.medicalRecord.findMany({
    where: { ...records, status: "ACTIVE" },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { ...RECORD_DETAILS, scope: true },
  });
  const scopes = new Set(rows.map(({ scope }) => scope));
  const pdf = await renderRecordsPdf(
    person,
    rows.map(({ scope: _, ...row }) => toRecordDetails(row)),
    locale,
    new Date(),
  );
  // If this throws, nobody gets the file (AUDIT-01).
  await writeAudit({
    ...actor,
    action: "RECORD_EXPORTED",
    patientId,
    resourceType: "patient",
    resourceId: patientId,
    metadata: { scopes: [...scopes] },
  });
  return { pdf: pdf.toString("base64") };
}
