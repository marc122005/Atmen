import "dotenv/config";

import { StorageClient } from "@supabase/storage-js";

import { createSeedClient } from "../prisma/seed/client";

const url = process.env.DIRECT_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("Browser tests only run against a local database");

/** For what a test can't do in the browser, such as opening an email. */
export const db = createSeedClient(url);

const storageUrl = process.env.SUPABASE_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(new URL(storageUrl).hostname))
  throw new Error("Browser tests only run against local storage");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const storage = new StorageClient(`${storageUrl}/storage/v1`, {
  apikey: key,
  Authorization: `Bearer ${key}`,
});

/** In the order they can be deleted. */
const RECORD_TABLES = [
  "record_files",
  "lab_results",
  "lab_reports",
  "imaging_studies",
  "diagnoses",
  "prescription_items",
  "prescriptions",
  "allergies",
  "medications",
  "clinical_notes",
];

/** Records can't be deleted (DATA-06), so this turns that rule off for one transaction. */
async function deleteRecords(patientIds: string[]) {
  const ids = (
    await db.medicalRecord.findMany({
      where: { patientId: { in: patientIds } },
      select: { id: true },
    })
  ).map(({ id }) => id);
  if (!ids.length) return;
  const idColumn = (table: string) =>
    ({ lab_results: "lab_report_id", prescription_items: "prescription_id" })[
      table
    ] ?? "record_id";
  await db.$transaction(async (tx) => {
    const tables = [
      ...RECORD_TABLES.map((name) => ({ name, column: idColumn(name) })),
      { name: "medical_records", column: "id" },
    ];
    // First, like the app when it saves a record. In another order, tests that run together block each other.
    await tx.$executeRaw`LOCK TABLE medical_records IN ACCESS EXCLUSIVE MODE`;
    for (const { name } of tables)
      await tx.$executeRawUnsafe(`ALTER TABLE "${name}" DISABLE TRIGGER USER`);
    for (const { name, column } of tables)
      await tx.$executeRawUnsafe(
        `DELETE FROM "${name}" WHERE "${column}" = ANY($1::uuid[])`,
        ids,
      );
    for (const { name } of tables)
      await tx.$executeRawUnsafe(`ALTER TABLE "${name}" ENABLE TRIGGER USER`);
  });
}

/** Deletes accounts a test made. */
export async function deleteAccounts(emails: string[]) {
  // Without a list, Prisma leaves the filter out, and that means everyone.
  if (!Array.isArray(emails)) throw new Error("Which accounts?");
  const users = await db.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const ids = { in: users.map(({ id }) => id) };
  const clinic = { ownerUserId: ids };
  await db.verificationRequest.deleteMany({
    where: { OR: [{ clinic }, { doctor: { userId: ids } }] },
  });
  const hours = { where: { OR: [{ clinic }, { doctor: { userId: ids } }] } };
  // Also the children they added, who have no account.
  const ofAccounts = { OR: [{ userId: ids }, { createdById: ids }] };
  const patients = await db.patient.findMany({
    where: ofAccounts,
    select: { id: true },
  });
  const patientIds = patients.map(({ id }) => id);
  await db.amendmentRequest.deleteMany({
    where: { patientId: { in: patientIds } },
  });
  await deleteRecords(patientIds);
  await db.doctorReview.deleteMany({
    where: {
      OR: [{ patientId: { in: patientIds } }, { doctor: { userId: ids } }],
    },
  });
  await db.clinicTask.deleteMany({ where: { clinic } });
  await db.expense.deleteMany({ where: { clinic } });
  await db.refund.deleteMany({ where: { clinic } });
  await db.payment.deleteMany({ where: { clinic } });
  await db.invoiceItem.deleteMany({ where: { clinic } });
  await db.invoice.deleteMany({ where: { clinic } });
  // After the records, because those can belong to a visit.
  await db.appointment.deleteMany({
    where: {
      OR: [
        { clinic },
        { doctor: { userId: ids } },
        { patient: { OR: [{ userId: ids }, { createdById: ids }] } },
        { bookedById: ids },
      ],
    },
  });
  await db.clinicPatient.deleteMany({
    where: { OR: [{ clinic }, { patientId: { in: patientIds } }] },
  });
  await db.availabilityRule.deleteMany(hours);
  await db.availabilityException.deleteMany(hours);
  await db.clinicInvitation.deleteMany({ where: { clinic } });
  await db.clinicMember.deleteMany({
    where: { OR: [{ clinic }, { userId: ids }] },
  });
  await db.room.deleteMany({ where: { clinic } });
  await db.clinicService.deleteMany({ where: { clinic } });
  await db.clinicBranch.deleteMany({ where: { clinic } });
  await db.clinic.deleteMany({ where: clinic });
  await db.consent.deleteMany({
    where: { OR: [{ patient: { userId: ids } }, { requestedById: ids }] },
  });
  await db.doctorSpecialty.deleteMany({ where: { doctor: { userId: ids } } });
  await db.doctor.deleteMany({ where: { userId: ids } });
  const ofPatients = { where: { patientId: { in: patientIds } } };
  await db.breakGlassAccess.deleteMany(ofPatients);
  await db.familyHistoryEntry.deleteMany(ofPatients);
  await db.familyLink.deleteMany({
    where: {
      OR: [
        { patientId: { in: patientIds } },
        { relativePatientId: { in: patientIds } },
      ],
    },
  });
  await db.notification.deleteMany({ where: { userId: ids } });
  await db.emergencyContact.deleteMany(ofPatients);
  await db.emergencyProfile.deleteMany(ofPatients);
  const files = { ownerUserId: ids };
  for (const { bucket, storageKey } of await db.file.findMany({ where: files }))
    await storage.from(bucket).remove([storageKey]);
  await db.file.deleteMany({ where: files });
  await db.patient.deleteMany({ where: ofAccounts });
  await db.verification.deleteMany({ where: { value: ids } });
  await db.user.deleteMany({ where: { id: ids } });
}
