import "server-only";

import { createHash } from "node:crypto";

import { TRPCError } from "@trpc/server";
import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";

import {
  FILE_KINDS,
  type FileKind,
  isAllowedSize,
  isAllowedType,
  type Upload,
  type UploadConfirmation,
} from "~/schemas/file";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { decrypt, encrypt } from "~/server/lib/encryption";
import { can } from "~/server/lib/permissions";
import { takeAttempt } from "~/server/lib/ratelimit";
import {
  createUploadUrl,
  createViewUrl,
  deleteStoredFile,
  readStoredFile,
  storeFile,
} from "~/server/lib/storage";
import { stripMetadata } from "~/server/lib/strip-metadata";
import { assertConsent } from "~/server/services/consent";

/**
 * A file goes from the browser straight to storage, so nothing about it is known until it is there:
 * getUploadUrl gives a place to put it, and confirmUpload checks what was really uploaded (FILE-02).
 */

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

const HOUR_MS = 60 * 60_000;
/** As long as Supabase accepts the upload. */
const UPLOAD_MS = 2 * HOUR_MS;
/** How long someone can take to finish the sign-up form. */
const LICENSE_MS = 24 * HOUR_MS;

const kindSchema = z.enum(Object.keys(FILE_KINDS) as [FileKind]);

/** Waiting to be checked. Only the person who asked for it can confirm it. */
const uploadTicket = z.object({
  type: z.literal("upload"),
  kind: kindSchema,
  key: z.string(),
  /** Null while signing up. */
  ownerId: z.uuid().nullable(),
  expiresAt: z.number(),
});

const checkedFile = z.object({
  kind: kindSchema,
  key: z.string(),
  mimeType: z.string(),
  size: z.int(),
  sha256: z.string(),
  name: z.string(),
});
type CheckedFile = z.infer<typeof checkedFile>;

/** A license that is checked, but whose owner has no account yet. */
const licenseTicket = checkedFile.extend({
  type: z.literal("license"),
  expiresAt: z.number(),
});

const createTicket = (
  content: z.infer<typeof uploadTicket> | z.infer<typeof licenseTicket>,
) => encrypt(JSON.stringify(content));

/** Null if it isn't one of ours, was changed, is of another type or too old. */
function readTicket<T extends { expiresAt: number }>(
  schema: z.ZodType<T>,
  ticket: string,
) {
  let content: unknown;
  try {
    content = JSON.parse(decrypt(ticket));
  } catch {
    return null;
  }
  const { data } = schema.safeParse(content);
  return data && data.expiresAt > Date.now() ? data : null;
}

async function startUpload(kind: FileKind, ownerId: string | null) {
  const { key, url } = await createUploadUrl(kind);
  const ticket = createTicket({
    type: "upload",
    kind,
    key,
    ownerId,
    expiresAt: Date.now() + UPLOAD_MS,
  });
  return { url, ticket };
}

/**
 * Checks what was uploaded: its size, and its real type from the first bytes, whatever its name or the
 * browser says (FILE-03). Pictures lose their hidden details. The upload itself is always deleted.
 */
async function checkUpload(
  { ticket, name }: UploadConfirmation,
  ownerId: string | null,
): Promise<CheckedFile> {
  const upload = readTicket(uploadTicket, ticket);
  if (upload?.ownerId !== ownerId) throw notFound();
  const { kind, key } = upload;
  const file = await readStoredFile(kind, key);
  if (!file) throw notFound();

  const mimeType = (await fileTypeFromBuffer(file))?.mime;
  const content =
    isAllowedSize(kind, file.length) && isAllowedType(kind, mimeType)
      ? stripMetadata(file, mimeType)
      : null;
  if (!content || !isAllowedType(kind, mimeType)) {
    await deleteStoredFile(kind, key);
    throw new TRPCError({ code: "BAD_REQUEST", message: "WRONG_FILE" });
  }
  // A new copy of exactly what was checked, in a place the uploader doesn't know.
  const storedKey = await storeFile(kind, content, mimeType);
  await deleteStoredFile(kind, key);
  return {
    kind,
    key: storedKey,
    mimeType,
    size: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
    name,
  };
}

const saveFile = (
  tx: Transaction,
  { kind, key, mimeType, size, sha256, name }: CheckedFile,
  owner: { ownerUserId: string; patientId?: string },
) =>
  tx.file.create({
    data: {
      ...owner,
      bucket: FILE_KINDS[kind].bucket,
      storageKey: key,
      originalName: name,
      mimeType,
      sizeBytes: size,
      sha256,
      purpose: kind,
      status: "READY",
    },
    select: { id: true },
  });

/**
 * Patients can add to their own file, owners can add their clinic's logo, and everyone has their own
 * picture. A license is only uploaded while signing up.
 */
function assertCanUpload({ actorRole }: Actor, kind: FileKind) {
  const isAllowed =
    kind === "AVATAR" ||
    (kind !== "LICENSE" &&
      actorRole &&
      can(
        actorRole,
        kind === "CLINIC_LOGO" ? "clinic:manage" : "records:upload",
      ));
  if (!isAllowed) throw new TRPCError({ code: "FORBIDDEN" });
}

/** The size and type were checked by uploadSchema. They are only what the browser claims. */
export async function getUploadUrl(actor: Actor, { kind }: Upload) {
  assertCanUpload(actor, kind);
  if (!actor.actorUserId) throw notFound();
  return startUpload(kind, actor.actorUserId);
}

export async function confirmUpload(
  { actorUserId }: Actor,
  confirmation: UploadConfirmation,
) {
  if (!actorUserId) throw notFound();
  const file = await checkUpload(confirmation, actorUserId);
  try {
    const patient =
      FILE_KINDS[file.kind].bucket === "records"
        ? await db.patient.findUniqueOrThrow({
            where: { userId: actorUserId },
            select: { id: true },
          })
        : null;
    return await saveFile(db, file, {
      ownerUserId: actorUserId,
      ...(patient && { patientId: patient.id }),
    });
  } catch (error) {
    await deleteStoredFile(file.kind, file.key);
    throw error;
  }
}

/**
 * Makes a picture someone uploaded their own, in the transaction that saves their profile. Returns the
 * stored file of the picture before it, to delete once everything is saved.
 */
export async function setAvatar(
  tx: Transaction,
  userId: string,
  fileId: string,
) {
  const own = {
    ownerUserId: userId,
    purpose: "AVATAR",
    status: "READY",
    deletedAt: null,
  } as const;
  const file = await tx.file.findFirst({
    where: { ...own, id: fileId },
    select: { id: true },
  });
  if (!file) throw notFound();
  const { image } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { image: true },
  });
  if (image === fileId) return null;
  await tx.user.update({
    where: { id: userId },
    data: { image: fileId },
    select: { id: true },
  });
  if (!image) return null;
  const { storageKey } = await tx.file.update({
    where: { id: image },
    data: { deletedAt: new Date() },
    select: { storageKey: true },
  });
  return storageKey;
}

/** Gives a logo that someone just uploaded to their clinic. */
export async function claimClinicLogo(
  { actorUserId }: Actor,
  clinicId: string,
  fileId: string,
) {
  if (!actorUserId) throw notFound();
  const { count } = await db.file.updateMany({
    where: {
      id: fileId,
      ownerUserId: actorUserId,
      purpose: "CLINIC_LOGO",
      status: "READY",
      deletedAt: null,
      OR: [{ clinicId: null }, { clinicId }],
    },
    data: { clinicId },
  });
  if (!count) throw notFound();
}

/** Once the clinic has another one. */
export async function deleteClinicLogo(fileId: string) {
  const { storageKey } = await db.file.update({
    where: { id: fileId },
    data: { deletedAt: new Date() },
    select: { storageKey: true },
  });
  await deleteStoredFile("CLINIC_LOGO", storageKey);
}

/** For someone without an account, so it is limited for each IP address (AUTH-07). */
export async function getLicenseUploadUrl(ip: string | null) {
  if (!(await takeAttempt("license-upload", [ip])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_UPLOADS",
    });
  return startUpload("LICENSE", null);
}

/** The file is saved together with the account: see `saveLicense`. */
export async function confirmLicenseUpload(confirmation: UploadConfirmation) {
  const file = await checkUpload(confirmation, null);
  return {
    licenseFile: createTicket({
      ...file,
      type: "license",
      expiresAt: Date.now() + LICENSE_MS,
    }),
  };
}

/** Whether a sign-up can still use this license. One file can't belong to two accounts. */
export async function isLicenseUsable(ticket: string) {
  const license = readTicket(licenseTicket, ticket);
  if (!license) return false;
  const { bucket } = FILE_KINDS.LICENSE;
  return !(await db.file.count({ where: { bucket, storageKey: license.key } }));
}

/** Saves the license of a new user, in the transaction that creates them. */
export async function saveLicense(
  tx: Transaction,
  userId: string,
  ticket: string,
) {
  const license = readTicket(licenseTicket, ticket);
  if (!license) throw new Error("License ticket is not valid any more");
  const { id } = await saveFile(tx, license, { ownerUserId: userId });
  return id;
}

/**
 * A link that shows a file for 5 minutes (FILE-06). People can open their own files. Anyone else needs
 * the patient's consent for every record the file belongs to. Each link is in the audit log.
 */
export async function getViewUrl(actor: Actor, fileId: string) {
  const file = await db.file.findFirst({
    where: { id: fileId, status: "READY", deletedAt: null },
    select: {
      ownerUserId: true,
      patientId: true,
      purpose: true,
      storageKey: true,
      patient: { select: { userId: true } },
      records: {
        where: { record: { deletedAt: null } },
        select: { record: { select: { id: true, scope: true } } },
      },
    },
  });
  const { data: kind } = kindSchema.safeParse(file?.purpose);
  if (!file || !kind || !actor.actorUserId) throw notFound();

  const entry = {
    ...actor,
    action: "FILE_URL_ISSUED",
    patientId: file.patientId,
    resourceType: "file",
    resourceId: fileId,
  } as const;
  // A patient's file is theirs, also when someone else uploaded it.
  const ownerId = file.patientId ? file.patient?.userId : file.ownerUserId;
  if (ownerId !== actor.actorUserId) {
    if (!file.patientId || file.records.length === 0) {
      await writeAudit({ ...entry, metadata: { allowed: false } });
      throw notFound();
    }
    const { patientId } = file;
    // For each record, because a relative can't see the private ones.
    for (const { record } of file.records)
      await assertConsent({
        actor,
        patientId,
        scope: record.scope,
        recordId: record.id,
      });
  }
  // Before the link is made, so there is never one that is not in the log.
  await writeAudit({ ...entry, metadata: { allowed: true } });
  return { url: await createViewUrl(kind, file.storageKey) };
}
