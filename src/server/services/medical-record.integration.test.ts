import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  newRecordSchema,
  type NewRecord,
  recordListSchema,
} from "~/schemas/medical-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { Prisma } from "../../../generated/prisma/client";
import type { RecordScope } from "../../../generated/prisma/enums";

import { addOwnRecord, getRecord, listOwnRecords } from "./medical-record";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
  doctor = await createTestDoctor("doctor");
});

const common = { date: "2026-03-10", details: "", fileIds: [] };
const lab = (changes: object = {}) =>
  newRecordSchema.parse({
    ...common,
    type: "LAB_REPORT",
    title: "Blood sugar",
    labName: "Al-Borg",
    ...changes,
  });
const add = (record: NewRecord = lab(), actor = patient.actor) =>
  addOwnRecord(actor, record);

const list = (input: object = {}, actor = patient.actor) =>
  listOwnRecords(actor, recordListSchema.parse(input));
const titles = async (input?: object) =>
  (await list(input)).items.map(({ title }) => title);

let nextKey = 0;
const createFile = (data: Partial<Prisma.FileUncheckedCreateInput> = {}) =>
  db.file.create({
    data: {
      ownerUserId: patient.userId,
      patientId: patient.patientId,
      bucket: "records",
      storageKey: `files/${++nextKey}`,
      originalName: "labs.pdf",
      mimeType: "application/pdf",
      sizeBytes: 10,
      sha256: "test",
      purpose: "LAB_REPORT",
      status: "READY",
      ...data,
    },
  });

/** What a doctor writes, which patients can't. */
const createDoctorRecord = (
  data: Partial<Prisma.MedicalRecordUncheckedCreateInput> = {},
) =>
  db.medicalRecord.create({
    data: {
      patientId: patient.patientId,
      createdById: doctor.userId,
      doctorId: doctor.doctorId,
      type: "VISIT_NOTE",
      scope: "VISITS",
      occurredAt: new Date("2026-01-01T10:00:00Z"),
      title: "Check-up",
      source: "DOCTOR",
      ...data,
    },
  });

const getAudit = () =>
  db.auditLog.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      actorUserId: true,
      action: true,
      patientId: true,
      resourceType: true,
      resourceId: true,
      metadata: true,
    },
  });

describe("adding a record", () => {
  it("saves every type with its details and scope", async () => {
    const records = [
      [lab(), "LABS", { labReport: { labName: "Al-Borg" } }],
      [
        { type: "IMAGING", modality: "XRAY" },
        "IMAGING",
        { imagingStudy: { modality: "XRAY" } },
      ],
      [
        { type: "DIAGNOSIS", clinicalStatus: "CHRONIC" },
        "DIAGNOSES",
        { diagnosis: { clinicalStatus: "CHRONIC" } },
      ],
      // From a doctor who is not on Atmen.
      [{ type: "PRESCRIPTION" }, "PRESCRIPTIONS", { prescription: {} }],
      [
        { type: "MEDICATION", dose: "20 mg", frequency: "", isActive: false },
        "MEDICATIONS",
        { medication: { dose: "20 mg", frequency: null, isActive: false } },
      ],
      [
        {
          type: "ALLERGY",
          category: "DRUG",
          severity: "SEVERE",
          reaction: "Rash",
        },
        "ALLERGIES",
        { allergy: { severity: "SEVERE", reaction: "Rash" } },
      ],
      [{ type: "VISIT_NOTE", details: "Felt dizzy" }, "VISITS", {}],
    ] as const;
    for (const [changes, scope, details] of records) {
      const record = newRecordSchema.parse({
        ...common,
        title: "Test",
        ...changes,
      });
      const { id } = await add(record);
      expect(
        await db.medicalRecord.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({
        patientId: patient.patientId,
        createdById: patient.userId,
        doctorId: null,
        source: "PATIENT_UPLOAD",
        scope,
        // Midnight in Cairo.
        occurredAt: new Date("2026-03-09T22:00:00Z"),
      });
      expect(await getRecord(patient.actor, id)).toMatchObject({
        ...details,
        details: record.details || null,
      });
    }
  });

  it("is in the audit log, or is not saved", async () => {
    const { id } = await add();
    expect(await getAudit()).toEqual([
      {
        actorUserId: patient.userId,
        action: "RECORD_CREATED",
        patientId: patient.patientId,
        resourceType: "medical_record",
        resourceId: id,
        metadata: { scopes: ["LABS"] },
      },
    ]);
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(add()).rejects.toThrow("failed");
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("only takes the patient's own new files", async () => {
    const { id } = await createFile();
    const record = await add(lab({ fileIds: [id] }));
    expect((await getRecord(patient.actor, record.id)).files).toEqual([
      { id, originalName: "labs.pdf" },
    ]);

    const wrong = [
      id, // Already part of a record.
      crypto.randomUUID(),
      (
        await createFile({
          ownerUserId: other.userId,
          patientId: other.patientId,
        })
      ).id,
      (await createFile({ ownerUserId: doctor.userId })).id,
      (await createFile({ status: "PENDING_UPLOAD" })).id,
      (await createFile({ deletedAt: new Date() })).id,
      (await createFile({ bucket: "avatars", purpose: "AVATAR" })).id,
    ];
    const { id: usable } = await createFile();
    for (const fileId of wrong)
      await expect(
        add(lab({ fileIds: [usable, fileId] })),
      ).rejects.toMatchObject(NOT_FOUND);
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("refuses what makes no sense", () => {
    const isValid = (changes: object) =>
      newRecordSchema.safeParse({ ...lab(), ...changes }).success;
    const id = crypto.randomUUID();
    expect(isValid({})).toBe(true);
    for (const changes of [
      { title: " " },
      { date: "2999-01-01" },
      { date: "2026-02-30" },
      { type: "ALLERGY" },
      { fileIds: [id, id] },
      { fileIds: Array.from({ length: 6 }, () => crypto.randomUUID()) },
    ])
      expect(isValid(changes)).toBe(false);
  });
});

describe("the timeline", () => {
  it("goes through the patient's own records, newest first", async () => {
    for (const day of [1, 3, 2, 2, 2])
      await add(lab({ title: `Day ${day}`, date: `2026-03-0${day}` }));
    await add(lab({ title: "Other" }), other.actor);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list({ limit: 2, cursor });
      seen.push(...page.items.map(({ title }) => title));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(["Day 3", "Day 2", "Day 2", "Day 2", "Day 1"]);
  });

  it("leaves out deleted and replaced records", async () => {
    const { id } = await add();
    await add(lab({ title: "Kept" }));
    const replaced = await createDoctorRecord({ status: "SUPERSEDED" });
    await db.medicalRecord.delete({ where: { id } });
    expect(await titles()).toEqual(["Kept"]);
    await expect(getRecord(patient.actor, id)).rejects.toMatchObject(NOT_FOUND);
    await getRecord(patient.actor, replaced.id);
  });

  it("filters by type and by whole days in Cairo", async () => {
    await add(lab({ title: "9 March", date: "2026-03-09" }));
    await add(lab({ title: "10 March", date: "2026-03-10" }));
    // 00:30 on 11 March in Cairo, still 10 March in UTC.
    await createDoctorRecord({
      title: "11 March",
      occurredAt: new Date("2026-03-10T22:30:00Z"),
    });
    expect(await titles({ types: ["LAB_REPORT"] })).toEqual([
      "10 March",
      "9 March",
    ]);
    expect(await titles({ types: ["ALLERGY"] })).toEqual([]);
    expect(await titles({ dates: { from: "2026-03-10" } })).toEqual([
      "11 March",
      "10 March",
    ]);
    const day = { from: "2026-03-10", to: "2026-03-10" };
    expect(await titles({ dates: day })).toEqual(["10 March"]);
    expect(
      recordListSchema.safeParse({
        dates: { from: "2026-03-11", to: "2026-03-10" },
      }).success,
    ).toBe(false);
  });

  it("searches titles, details, labs and doctors", async () => {
    await add(lab({ title: "HbA1c 100%", details: "Before_food" }));
    await add(lab({ title: "X", labName: "Other lab" }));
    await createDoctorRecord({ title: "Visit" });
    const note = { ...common, type: "VISIT_NOTE", title: "Note" };
    await add(newRecordSchema.parse({ ...note, details: "Headache" }));
    for (const [search, found] of [
      ["hba1c", "HbA1c 100%"],
      ["BORG", "HbA1c 100%"],
      ["doctor", "Visit"],
      ["headache", "Note"],
      // These two mean "anything" in SQL.
      ["%", "HbA1c 100%"],
      ["_", "HbA1c 100%"],
    ] as const)
      expect(await titles({ search })).toEqual([found]);
    expect(await titles({ search: "\\" })).toEqual([]);
    expect(await titles({ search: " " })).toHaveLength(4);
  });

  it("says whether lab results are normal, if there are any", async () => {
    const { id } = await add();
    const isNormal = async () => (await list()).items[0]!.isLabNormal;
    const addResult = (flag: "NORMAL" | "HIGH") =>
      db.labResult.create({
        data: {
          labReportId: id,
          patientId: patient.patientId,
          testName: "LDL",
          valueNumeric: "4.10",
          flag,
        },
      });
    expect(await isNormal()).toBeNull();
    await addResult("NORMAL");
    expect(await isNormal()).toBe(true);
    await addResult("HIGH");
    expect(await isNormal()).toBe(false);
    expect((await getRecord(patient.actor, id)).labResults[0]).toMatchObject({
      testName: "LDL",
      value: "4.1",
    });
  });
});

describe("opening a record (AUDIT-01)", () => {
  const view = (resourceId: string, actorUserId: string, allowed = true) => ({
    actorUserId,
    action: "RECORD_VIEWED",
    patientId: patient.patientId,
    resourceType: "medical_record",
    resourceId,
    metadata: { scopes: ["LABS"], allowed },
  });

  it("is in the audit log, or shows nothing", async () => {
    const { id } = await add();
    await getRecord(patient.actor, id);
    expect((await getAudit()).slice(1)).toEqual([view(id, patient.userId)]);
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(getRecord(patient.actor, id)).rejects.toThrow("failed");
  });

  it("is refused for another patient, and logged (TEST-02)", async () => {
    const { id } = await add();
    await expect(getRecord(other.actor, id)).rejects.toMatchObject(NOT_FOUND);
    expect((await getAudit()).slice(1)).toEqual([
      view(id, other.userId, false),
    ]);
    await expect(
      getRecord(patient.actor, crypto.randomUUID()),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("needs a consent that is active and covers it for a doctor (TEST-02)", async () => {
    const { id } = await add();
    const open = () => getRecord(doctor.actor, id);
    const share = (scopes: RecordScope[], minutes: number) =>
      db.consent.create({
        data: {
          patientId: patient.patientId,
          granteeType: "DOCTOR",
          granteeDoctorId: doctor.doctorId,
          requestedById: doctor.userId,
          status: "ACTIVE",
          scopes,
          startsAt: new Date(0),
          expiresAt: new Date(Date.now() + minutes * 60_000),
        },
      });
    await expect(open()).rejects.toMatchObject(NOT_FOUND);
    for (const [scopes, minutes] of [
      [["IMAGING"], 5],
      [["LABS"], -5],
    ] as const) {
      const consent = await share([...scopes], minutes);
      await expect(open()).rejects.toMatchObject(NOT_FOUND);
      await db.consent.delete({ where: { id: consent.id } });
    }
    const { id: consentId } = await share(["LABS"], 5);
    expect(await open()).toMatchObject({ title: "Blood sugar" });
    await db.consent.update({
      where: { id: consentId },
      data: { status: "REVOKED" },
    });
    await expect(open()).rejects.toMatchObject(NOT_FOUND);
  });

  it("shows encrypted details to the patient, never a private note (PRIV-02)", async () => {
    const { id } = await createDoctorRecord({
      sensitivity: "RESTRICTED",
      scope: "MENTAL_HEALTH",
      detailsEnc: encrypt("Anxiety"),
      clinicalNote: {
        create: { privateNoteEnc: encrypt("Only for the doctor") },
      },
    });
    const record = await getRecord(patient.actor, id);
    expect(record).toMatchObject({ details: "Anxiety", doctorName: "doctor" });
    expect(JSON.stringify(record)).not.toMatch(/private|v1:/i);
  });
});
