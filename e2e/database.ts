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

/** Deletes accounts a test made. */
export async function deleteAccounts(emails: string[]) {
  const users = await db.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const ids = { in: users.map(({ id }) => id) };
  const clinic = { ownerUserId: ids };
  await db.verificationRequest.deleteMany({
    where: { OR: [{ clinic }, { doctor: { userId: ids } }] },
  });
  await db.clinicMember.deleteMany({ where: { clinic } });
  await db.clinicBranch.deleteMany({ where: { clinic } });
  await db.clinic.deleteMany({ where: clinic });
  await db.doctorSpecialty.deleteMany({ where: { doctor: { userId: ids } } });
  await db.doctor.deleteMany({ where: { userId: ids } });
  await db.patient.deleteMany({ where: { userId: ids } });
  const files = { ownerUserId: ids };
  for (const { bucket, storageKey } of await db.file.findMany({ where: files }))
    await storage.from(bucket).remove([storageKey]);
  await db.file.deleteMany({ where: files });
  await db.verification.deleteMany({ where: { value: ids } });
  await db.user.deleteMany({ where: { id: ids } });
}
