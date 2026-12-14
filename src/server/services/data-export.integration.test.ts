import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newRecordSchema } from "~/schemas/medical-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

import { exportEverything, getExportPath } from "./data-export";
import { addRecord } from "./medical-record";
import { correctRecord } from "./record-correction";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

let patient: Awaited<ReturnType<typeof createTestPatient>>;
beforeEach(async () => {
  patient = await createTestPatient("patient");
});

const note = (title: string) =>
  newRecordSchema.parse({
    type: "VISIT_NOTE",
    title,
    date: "2026-03-10",
    details: "حساسية من البنسلين",
    fileIds: [],
  });

const addFile = (changes: object) =>
  db.file.create({
    data: {
      ownerUserId: patient.userId,
      patientId: patient.patientId,
      bucket: "records",
      storageKey: `files/${Math.random()}`,
      originalName: "cbc.pdf",
      mimeType: "application/pdf",
      sizeBytes: 10,
      sha256: "0",
      purpose: "LAB_REPORT",
      status: "READY",
      ...changes,
    },
    select: { id: true },
  });

describe("exporting everything (PRIV-07)", () => {
  it("has all of the patient's own data and nobody else's", async () => {
    const other = await createTestPatient("stranger");
    const doctor = await createTestDoctor("doctor");
    await addRecord(other.actor, { record: note("Not mine") });
    const { id: recordId } = await addRecord(patient.actor, {
      record: note("Old"),
    });
    await correctRecord(patient.actor, {
      recordId,
      reason: "Typo",
      record: note("New"),
    });
    await db.patient.update({
      where: { id: patient.patientId },
      data: { nationalIdEnc: encrypt("29203141234567") },
    });
    await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        patientId: patient.patientId,
        bookedById: patient.userId,
        visitType: "TELEHEALTH",
        source: "PATIENT_APP",
        startsAt: new Date("2026-03-10T10:00:00Z"),
        endsAt: new Date("2026-03-10T10:30:00Z"),
      },
    });
    const file = await addFile({});
    await addFile({ deletedAt: new Date() });
    await addFile({ ownerUserId: other.userId, patientId: other.patientId });

    const result = await exportEverything(patient.actor, "ar");
    expect(Buffer.from(result.pdf, "base64").subarray(0, 5).toString()).toBe(
      "%PDF-",
    );
    expect(result.files).toEqual([{ id: file.id, path: "files/001-cbc.pdf" }]);
    expect(result.json).not.toMatch(/Not mine|stranger|29203141234567/);
    const data = JSON.parse(result.json) as Record<string, unknown>;
    expect(data).toMatchObject({
      account: { email: "patient@example.test" },
      person: { mrn: "MRN-patient", nationalId: "2920314•••••••" },
      // Both versions, so nothing is hidden.
      records: expect.arrayContaining([
        expect.objectContaining({ title: "Old", status: "SUPERSEDED" }),
        expect.objectContaining({
          title: "New",
          status: "ACTIVE",
          correctionReason: "Typo",
        }),
      ]) as unknown,
      visits: [{ doctor: { user: { name: "doctor" } } }],
    });

    expect(
      await db.auditLog.findMany({ where: { action: "RECORD_EXPORTED" } }),
    ).toMatchObject([
      { actorUserId: patient.userId, patientId: patient.patientId },
    ]);
  });

  it("is only for patients, and never without the audit log", async () => {
    const doctor = await createTestDoctor("doctor");
    await expect(exportEverything(doctor.actor, "ar")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(exportEverything(patient.actor, "en")).rejects.toThrow(
      "failed",
    );
  });

  it("gives every file a safe name of its own", () => {
    const path = (originalName: string | null, mimeType = "image/png") =>
      getExportPath(0, { originalName, mimeType });
    expect(path("../../etc/passwd")).toBe("files/001-.._.._etc_passwd.png");
    expect(path("تحليل دم.pdf", "application/pdf")).toBe(
      "files/001-تحليل دم.pdf",
    );
    expect(path("scan.exe")).toBe("files/001-scan.png");
    expect(path(null)).toBe("files/001.png");
  });
});
