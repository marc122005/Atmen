import "server-only";

import { randomUUID } from "node:crypto";

import { StorageClient } from "@supabase/storage-js";

import { env } from "~/env";
import { FILE_KINDS, type FileKind, type MimeType } from "~/schemas/file";

/**
 * Supabase Storage. Every bucket is private (FILE-01) and only this file talks to it. Nothing here checks
 * who is asking: that is done in src/server/services/file.ts.
 */
const storage = new StorageClient(`${env.SUPABASE_URL}/storage/v1`, {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
});

const getBucket = (kind: FileKind) => storage.from(FILE_KINDS[kind].bucket);

/** How long a link to look at a file works (FILE-06). */
export const VIEW_SECONDS = 5 * 60;

/** Random, because the name of a file can say who it is about. */
const createKey = (folder: "incoming" | "files") => `${folder}/${randomUUID()}`;

/** Where a browser can upload one file. It is not used for anything until it is checked. */
export async function createUploadUrl(kind: FileKind) {
  const key = createKey("incoming");
  const { data, error } = await getBucket(kind).createSignedUploadUrl(key);
  if (error) throw error;
  return { key, url: data.signedUrl };
}

/** Null if nothing was uploaded there. */
export async function readStoredFile(kind: FileKind, key: string) {
  // Throws on any other problem.
  if (!(await getBucket(kind).exists(key)).data) return null;
  const { data, error } = await getBucket(kind).download(key);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

/** Saves a checked file under a new name, so nobody who can upload knows where it is. */
export async function storeFile(
  kind: FileKind,
  content: Buffer,
  mimeType: MimeType,
) {
  const key = createKey("files");
  const { error } = await getBucket(kind).upload(key, content, {
    contentType: mimeType,
  });
  if (error) throw error;
  return key;
}

export async function deleteStoredFile(kind: FileKind, key: string) {
  const { error } = await getBucket(kind).remove([key]);
  if (error) throw error;
}

export async function createViewUrl(
  kind: FileKind,
  key: string,
  seconds = VIEW_SECONDS,
) {
  const { data, error } = await getBucket(kind).createSignedUrl(key, seconds);
  if (error) throw error;
  return data.signedUrl;
}
