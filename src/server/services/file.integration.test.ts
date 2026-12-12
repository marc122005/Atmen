import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FILE_KINDS, type FileKind } from "~/schemas/file";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { clearAttempts, MAX_ATTEMPTS } from "~/server/lib/ratelimit";
import { createViewUrl, VIEW_SECONDS } from "~/server/lib/storage";
import { setupTestDatabase } from "~/server/test/database";
import {
  deleteStoredFiles,
  PDF,
  put,
  storage,
  uploadLicense,
} from "~/server/test/files";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { RecordScope } from "../../../generated/prisma/enums";

import {
  confirmLicenseUpload,
  confirmUpload,
  getLicenseUploadUrl,
  getUploadUrl,
  getViewUrl,
  isLicenseUsable,
} from "./file";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };
const WRONG_FILE = { code: "BAD_REQUEST", message: "WRONG_FILE" };
/** The start of every Windows program. */
const EXE = Buffer.concat([
  Buffer.from("MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff\0\0", "latin1"),
  Buffer.alloc(200),
]);

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  clearAttempts();
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
});
afterEach(deleteStoredFiles);

const start = (actor = patient.actor, kind: FileKind = "LAB_REPORT") =>
  getUploadUrl(actor, { kind, mimeType: "application/pdf", size: PDF.length });

async function upload() {
  const { url, ticket } = await start();
  expect(await put(url, PDF)).toBe(200);
  return confirmUpload(patient.actor, { ticket, name: "Salma labs.pdf" });
}

/** The places in the bucket where something was uploaded but not checked. */
const listIncoming = async (bucket = "records") =>
  (await storage.from(bucket).list("incoming", { limit: 1000 })).data!.map(
    ({ name }) => name,
  );

describe("the buckets (FILE-01, FILE-05)", () => {
  it.each(Object.values(FILE_KINDS))(
    "$bucket is private and has the limits of the app",
    async ({ bucket, maxBytes, mimeTypes }) => {
      const { data } = await storage.getBucket(bucket);
      expect(data).toMatchObject({
        public: false,
        file_size_limit: maxBytes,
        allowed_mime_types: [...mimeTypes],
      });
    },
  );

  it("refuse a type that is not allowed", async () => {
    const { url } = await start();
    expect(await put(url, EXE, "application/x-msdownload")).not.toBe(200);
  });
});

describe("uploading (FILE-02, FILE-03)", () => {
  it("saves a checked file in the patient's own file", async () => {
    const before = await listIncoming();
    const { id } = await upload();
    const file = await db.file.findUniqueOrThrow({ where: { id } });
    expect(file).toMatchObject({
      ownerUserId: patient.userId,
      patientId: patient.patientId,
      bucket: "records",
      mimeType: "application/pdf",
      sizeBytes: BigInt(PDF.length),
      purpose: "LAB_REPORT",
      status: "READY",
      originalName: "Salma labs.pdf",
    });
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    // Nothing about the person in the path.
    expect(file.storageKey).toMatch(/^files\/[0-9a-f-]{36}$/);
    expect(await listIncoming()).toEqual(before);
  });

  it("refuses and deletes a program called .pdf", async () => {
    const before = await listIncoming();
    const { url, ticket } = await start();
    expect(await put(url, EXE)).toBe(200);
    expect(await listIncoming()).toHaveLength(before.length + 1);
    await expect(
      confirmUpload(patient.actor, { ticket, name: "labs.pdf" }),
    ).rejects.toMatchObject(WRONG_FILE);
    expect(await listIncoming()).toEqual(before);
    expect(await db.file.count()).toBe(0);
  });

  it("refuses a real type that this kind of file can't have", async () => {
    const { url, ticket } = await start(patient.actor, "AVATAR");
    expect(await put(url, PDF, "image/png")).toBe(200);
    await expect(
      confirmUpload(patient.actor, { ticket, name: "me.png" }),
    ).rejects.toMatchObject(WRONG_FILE);
  });

  it("only lets the person who started it finish it, once", async () => {
    const { url, ticket } = await start();
    const name = "labs.pdf";
    // Nothing is there yet.
    await expect(
      confirmUpload(patient.actor, { ticket, name }),
    ).rejects.toMatchObject(NOT_FOUND);
    await put(url, PDF);
    const other = await createTestPatient("other");
    for (const attempt of [
      confirmUpload(other.actor, { ticket, name }),
      confirmLicenseUpload({ ticket, name }),
      confirmUpload(patient.actor, { ticket: encrypt("{}"), name }),
      confirmUpload(patient.actor, { ticket: "v1:a:b:c", name }),
    ])
      await expect(attempt).rejects.toMatchObject(NOT_FOUND);

    await confirmUpload(patient.actor, { ticket, name });
    await expect(
      confirmUpload(patient.actor, { ticket, name }),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("is refused when it took too long", async () => {
    const { url, ticket } = await start();
    await put(url, PDF);
    const later = Date.now() + 3 * 60 * 60_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    const attempt = confirmUpload(patient.actor, { ticket, name: "a.pdf" });
    await expect(attempt).rejects.toMatchObject(NOT_FOUND);
    clock.mockRestore();
    await confirmUpload(patient.actor, { ticket, name: "a.pdf" });
  });

  it("is only for people who may add that kind", async () => {
    const FORBIDDEN = { code: "FORBIDDEN" };
    await expect(start(doctor.actor)).rejects.toMatchObject(FORBIDDEN);
    await expect(start(patient.actor, "LICENSE")).rejects.toMatchObject(
      FORBIDDEN,
    );
    await start(doctor.actor, "AVATAR");
  });
});

describe("a license, before there is an account", () => {
  it("can be used until an account has it", async () => {
    const license = await uploadLicense();
    expect(await isLicenseUsable(license)).toBe(true);
    expect(await isLicenseUsable("v1:a:b:c")).toBe(false);
    // An upload that was never checked is not a license.
    const { ticket } = await getLicenseUploadUrl(null);
    expect(await isLicenseUsable(ticket)).toBe(false);

    const tomorrow = Date.now() + 25 * 60 * 60_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(tomorrow);
    expect(await isLicenseUsable(license)).toBe(false);
    clock.mockRestore();
  });

  it("is limited for each address", async () => {
    for (let count = 0; count < MAX_ATTEMPTS; count++)
      await getLicenseUploadUrl("203.0.113.7");
    await expect(getLicenseUploadUrl("203.0.113.7")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await getLicenseUploadUrl("203.0.113.8");
  });
});

/** Adds a file to a new record, so a doctor can be given access to it. */
const addToRecord = (fileId: string, scope: RecordScope) =>
  db.medicalRecord.create({
    data: {
      patientId: patient.patientId,
      createdById: patient.userId,
      type: "LAB_REPORT",
      scope,
      occurredAt: new Date(),
      title: "Test",
      source: "PATIENT_UPLOAD",
      files: { create: { fileId } },
    },
  });

const shareLabs = () =>
  db.consent.create({
    data: {
      patientId: patient.patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      status: "ACTIVE",
      scopes: ["LABS"],
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });

const getLinkAudit = () =>
  db.auditLog.findMany({
    where: { action: "FILE_URL_ISSUED" },
    orderBy: { createdAt: "asc" },
    select: { patientId: true, resourceId: true, metadata: true },
  });

describe("looking at a file (FILE-06)", () => {
  it("gives patients a 5-minute link to their own file, and logs it", async () => {
    const { id } = await upload();
    const { url } = await getViewUrl(patient.actor, id);
    const response = await fetch(url);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PDF);
    // No name in the link (PRIV-05).
    expect(url).not.toContain("Salma");

    const token = new URL(url).searchParams.get("token")!.split(".")[1]!;
    const { iat, exp } = JSON.parse(
      Buffer.from(token, "base64url").toString(),
    ) as { iat: number; exp: number };
    expect(exp - iat).toBe(5 * 60);
    expect(VIEW_SECONDS).toBe(5 * 60);
    expect(await getLinkAudit()).toEqual([
      {
        patientId: patient.patientId,
        resourceId: id,
        metadata: { allowed: true },
      },
    ]);
  });

  it("stops working when the time is over, and never works without a token", async () => {
    const { id } = await upload();
    const { storageKey } = await db.file.findUniqueOrThrow({ where: { id } });
    const url = await createViewUrl("LAB_REPORT", storageKey, 1);
    expect((await fetch(url)).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect((await fetch(url)).ok).toBe(false);
    expect((await fetch(url.split("?")[0]!)).ok).toBe(false);
  });

  it("needs the patient's consent for everyone else (TEST-02)", async () => {
    const { id } = await upload();
    const open = () => getViewUrl(doctor.actor, id);
    await shareLabs();
    // Not part of any record yet, so nobody else can have access.
    await expect(open()).rejects.toMatchObject(NOT_FOUND);
    await addToRecord(id, "LABS");
    await open();

    // Also part of something that was not shared.
    await addToRecord(id, "MENTAL_HEALTH");
    await expect(open()).rejects.toMatchObject(NOT_FOUND);
    expect((await getLinkAudit()).map(({ metadata }) => metadata)).toEqual([
      { allowed: false },
      { allowed: true },
    ]);
  });

  it("stays the patient's, also when a doctor uploaded it", async () => {
    const { id } = await upload();
    await addToRecord(id, "LABS");
    await db.file.update({
      where: { id },
      data: { ownerUserId: doctor.userId },
    });
    await expect(getViewUrl(doctor.actor, id)).rejects.toMatchObject(NOT_FOUND);
    await getViewUrl(patient.actor, id);
  });

  it("is refused for other patients, deleted files and unknown ones", async () => {
    const { id } = await upload();
    await addToRecord(id, "LABS");
    const other = await createTestPatient("other");
    await expect(getViewUrl(other.actor, id)).rejects.toMatchObject(NOT_FOUND);
    await db.file.update({ where: { id }, data: { deletedAt: new Date() } });
    for (const fileId of [id, crypto.randomUUID()])
      await expect(getViewUrl(patient.actor, fileId)).rejects.toMatchObject(
        NOT_FOUND,
      );
  });

  it("gives no link when the log can't be written", async () => {
    const { id } = await upload();
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(getViewUrl(patient.actor, id)).rejects.toThrow("failed");
  });
});
