import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newRecordSchema } from "~/schemas/medical-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import * as pdf from "~/server/pdf/records";
import { setupTestDatabase } from "~/server/test/database";
import { createTestPatient } from "~/server/test/people";

import { addOwnRecord } from "./medical-record";
import { correctOwnRecord } from "./record-correction";
import { exportOwnRecords } from "./record-export";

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
    details: "حساسية من البنسلين ≤ 5",
    fileIds: [],
  });

describe("exporting (PRIV-07)", () => {
  it("has the patient's own current records, and is in the audit log", async () => {
    const other = await createTestPatient("other");
    await addOwnRecord(other.actor, note("Other"));
    const { id: recordId } = await addOwnRecord(patient.actor, note("Old"));
    const { id } = await correctOwnRecord(patient.actor, {
      recordId,
      reason: "Typo",
      record: note("New"),
    });
    const render = vi.spyOn(pdf, "renderRecordsPdf");
    for (const locale of ["ar", "en"] as const) {
      const file = await exportOwnRecords(patient.actor, locale);
      const content = Buffer.from(file.pdf, "base64");
      expect(content.subarray(0, 5).toString()).toBe("%PDF-");
    }
    const [person, records] = render.mock.lastCall!;
    expect(person).toMatchObject({ fullName: "patient", mrn: "MRN-patient" });
    expect(records.map((record) => record.id)).toEqual([id]);

    expect(
      await db.auditLog.findMany({ where: { action: "RECORD_EXPORTED" } }),
    ).toMatchObject(
      Array.from({ length: 2 }, () => ({
        actorUserId: patient.userId,
        patientId: patient.patientId,
        resourceType: "patient",
        resourceId: patient.patientId,
        metadata: { scopes: ["VISITS"] },
      })),
    );
  });

  it("works without records, and never without the audit log", async () => {
    await exportOwnRecords(patient.actor, "ar");
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(exportOwnRecords(patient.actor, "ar")).rejects.toThrow(
      "failed",
    );
  });
});
