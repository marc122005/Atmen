import { StorageClient } from "@supabase/storage-js";

import { env } from "~/env";
import { db } from "~/server/db";
import {
  confirmLicenseUpload,
  getLicenseUploadUrl,
} from "~/server/services/file";

// These tests upload and delete for real.
if (!["127.0.0.1", "localhost"].includes(new URL(env.SUPABASE_URL).hostname))
  throw new Error("Tests only use local storage");

export const storage = new StorageClient(`${env.SUPABASE_URL}/storage/v1`, {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
});

export const PDF = Buffer.from("%PDF-1.4\n%%EOF\n");

/** What a browser does with an upload link. Returns the status. */
export const put = async (
  url: string,
  content: Buffer,
  type = "application/pdf",
) =>
  (
    await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": type },
      body: new Uint8Array(content),
    })
  ).status;

/** Uploads a license like the sign-up form does, and gives what the form then sends. */
export async function uploadLicense() {
  const { url, ticket } = await getLicenseUploadUrl(null);
  await put(url, PDF);
  return (await confirmLicenseUpload({ ticket, name: "license.pdf" }))
    .licenseFile;
}

/** Removes the stored files of the test that just ran. Call inside afterEach. */
export async function deleteStoredFiles() {
  for (const { bucket, storageKey } of await db.file.findMany())
    await storage.from(bucket).remove([storageKey]);
}
