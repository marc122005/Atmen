import "server-only";

import type { Locale } from "~/i18n/config";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { renderRecordsPdf } from "~/server/pdf/records";
import {
  notFound,
  RECORD_DETAILS,
  toRecordDetails,
} from "~/server/services/medical-record";

/** Everything in the patient's own timeline as one PDF, newest first (PRIV-07). */
export async function exportOwnRecords(
  actor: Actor,
  locale: Locale,
): Promise<{ pdf: string }> {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  const patient = await db.patient.findUnique({
    where: { userId: actorUserId },
    select: { id: true, fullName: true, mrn: true, dateOfBirth: true },
  });
  if (!patient) throw notFound();
  const { id: patientId, ...person } = patient;
  const rows = await db.medicalRecord.findMany({
    where: { patientId, status: "ACTIVE" },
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
