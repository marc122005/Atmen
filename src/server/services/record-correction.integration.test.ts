import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newRecordSchema, type NewRecord } from "~/schemas/medical-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { Prisma } from "../../../generated/prisma/client";
import type { RecordScope } from "../../../generated/prisma/enums";

import { addRecord, getRecord, listRecords } from "./medical-record";
import {
  answerCorrection,
  correctRecord,
  requestCorrection,
} from "./record-correction";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };
const REASON = "Wrong name";

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let otherDoctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
  doctor = await createTestDoctor("doctor");
  otherDoctor = await createTestDoctor("other-doctor");
});

const common = { date: "2026-03-10", details: "", fileIds: [] };
const lab = (changes: object = {}) =>
  newRecordSchema.parse({
    ...common,
    type: "LAB_REPORT",
    title: "Blood suger",
    labName: "Al-Borg",
    ...changes,
  });
const note = (changes: object = {}) =>
  newRecordSchema.parse({
    ...common,
    type: "VISIT_NOTE",
    title: "Check-up",
    ...changes,
  });

const correct = (
  recordId: string,
  record: NewRecord = lab({ title: "Blood sugar" }),
  actor = patient.actor,
) => correctRecord(actor, { recordId, reason: REASON, record });
const ask = (recordId: string, actor = patient.actor) =>
  requestCorrection(actor, { recordId, reason: REASON });
const answer = (
  requestId: string,
  record: NewRecord | null,
  actor = doctor.actor,
) => answerCorrection(actor, { requestId, record });

let nextKey = 0;
const createFile = () =>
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
    },
  });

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
      occurredAt: new Date("2026-03-10T10:30:00Z"),
      title: "Check-up",
      source: "DOCTOR",
      ...data,
    },
  });

const share = (scopes: RecordScope[], expiresAt = new Date(Date.now() + 1e6)) =>
  db.consent.create({
    data: {
      patientId: patient.patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      status: "ACTIVE",
      scopes,
      startsAt: new Date(0),
      expiresAt,
    },
  });

const getActions = async () =>
  (
    await db.auditLog.findMany({
      orderBy: { createdAt: "asc" },
      select: { action: true, resourceId: true, actorUserId: true },
    })
  ).map(({ action, resourceId, actorUserId }) => [
    action,
    resourceId,
    actorUserId,
  ]);

describe("a patient correcting their own record", () => {
  it("saves a new version and keeps the old one (DATA-06)", async () => {
    const { id: oldId } = await addRecord(patient.actor, { record: lab() });
    const { id } = await correct(oldId);

    const { items } = await listRecords(patient.actor, { limit: 20 });
    expect(items).toMatchObject([{ id, title: "Blood sugar" }]);
    expect(await getRecord(patient.actor, id)).toMatchObject({
      title: "Blood sugar",
      isCurrent: true,
      correction: { reason: REASON },
      previousId: oldId,
      canCorrect: "directly",
    });
    expect(await getRecord(patient.actor, oldId)).toMatchObject({
      title: "Blood suger",
      isCurrent: false,
      correction: null,
      canCorrect: null,
    });
    expect((await getActions()).slice(0, 2)).toEqual([
      ["RECORD_CREATED", oldId, patient.userId],
      ["RECORD_AMENDED", id, patient.userId],
    ]);

    // And that one can be corrected too.
    const { id: thirdId } = await correct(id);
    expect(await getRecord(patient.actor, thirdId)).toMatchObject({
      previousId: id,
    });
  });

  it("changes nothing when it can't be logged", async () => {
    const { id } = await addRecord(patient.actor, { record: lab() });
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(correct(id)).rejects.toThrow("failed");
    expect(await db.medicalRecord.findMany()).toMatchObject([
      { id, status: "ACTIVE" },
    ]);
  });

  it("is only for their own current records, of the same type", async () => {
    const { id } = await addRecord(patient.actor, { record: lab() });
    const { id: byDoctor } = await createDoctorRecord();
    await expect(correct(id, lab(), other.actor)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(correct(byDoctor, note())).rejects.toMatchObject(NOT_FOUND);
    await expect(correct(id, note())).rejects.toMatchObject({
      message: "WRONG_TYPE",
    });
    await expect(correct(crypto.randomUUID())).rejects.toMatchObject(NOT_FOUND);
    await correct(id);
    await expect(correct(id)).rejects.toMatchObject(NOT_FOUND);
    expect(await db.medicalRecord.count()).toBe(3);
  });

  it("works once when sent twice at the same moment", async () => {
    const { id } = await addRecord(patient.actor, { record: lab() });
    const results = await Promise.allSettled([correct(id), correct(id)]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await db.medicalRecord.count()).toBe(2);
  });

  it("can keep, remove and add files, but not take another record's", async () => {
    const [kept, removed, added, elsewhere] = await Promise.all([
      createFile(),
      createFile(),
      createFile(),
      createFile(),
    ]);
    const { id } = await addRecord(patient.actor, {
      record: lab({ fileIds: [kept.id, removed.id] }),
    });
    await addRecord(patient.actor, {
      record: lab({ fileIds: [elsewhere.id] }),
    });
    await expect(
      correct(id, lab({ fileIds: [elsewhere.id] })),
    ).rejects.toMatchObject(NOT_FOUND);

    const next = await correct(id, lab({ fileIds: [kept.id, added.id] }));
    const getFiles = async (recordId: string) =>
      (await getRecord(patient.actor, recordId)).files.map(({ id }) => id);
    expect(await getFiles(next.id)).toEqual([kept.id, added.id].sort());
    expect(await getFiles(id)).toEqual([kept.id, removed.id].sort());
  });

  it("keeps what the form doesn't ask for", async () => {
    const { id } = await addRecord(patient.actor, { record: lab() });
    await db.labResult.create({
      data: {
        labReportId: id,
        patientId: patient.patientId,
        testName: "LDL",
        valueNumeric: "142",
        refHigh: "130",
        flag: "HIGH",
      },
    });
    const next = await correct(id);
    const { labResults } = await getRecord(patient.actor, next.id);
    expect(labResults).toMatchObject([
      { testName: "LDL", value: "142", refHigh: "130", flag: "HIGH" },
    ]);
  });
});

describe("a patient asking a doctor for a correction", () => {
  it("is for a doctor's record, one request at a time", async () => {
    const { id: own } = await addRecord(patient.actor, { record: lab() });
    const { id } = await createDoctorRecord();
    const open = () => getRecord(patient.actor, id);
    expect(await open()).toMatchObject({
      canCorrect: "by-asking",
      request: null,
    });

    await expect(ask(own)).rejects.toMatchObject(NOT_FOUND);
    await expect(ask(id, other.actor)).rejects.toMatchObject(NOT_FOUND);
    const results = await Promise.allSettled([ask(id), ask(id)]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    await expect(ask(id)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "CORRECTION_ALREADY_OPEN",
    });
    expect(await open()).toMatchObject({
      canCorrect: null,
      request: { status: "OPEN", reason: REASON },
    });
    // Nothing changes until the doctor answers.
    expect(await db.medicalRecord.count()).toBe(2);
  });

  it("can ask again after the doctor refused", async () => {
    const { id } = await createDoctorRecord();
    await share(["VISITS"]);
    const request = await ask(id);
    expect(await answer(request.id, null)).toEqual({ id: null });
    expect(await getRecord(patient.actor, id)).toMatchObject({
      isCurrent: true,
      canCorrect: "by-asking",
      request: { status: "REJECTED" },
    });
    expect(
      await db.amendmentRequest.findUniqueOrThrow({
        where: { id: request.id },
      }),
    ).toMatchObject({ reviewedById: doctor.userId, resultingRecordId: null });
    await ask(id);
  });
});

describe("the doctor's answer", () => {
  it("saves a new version of their record", async () => {
    const old = await createDoctorRecord({
      type: "PRESCRIPTION",
      scope: "PRESCRIPTIONS",
      prescription: {
        create: {
          prescriberDoctorId: doctor.doctorId,
          issuedAt: new Date("2026-03-10T10:30:00Z"),
          notes: "After food",
          items: { create: { drugName: "Atorvastatin", durationDays: 30 } },
        },
      },
    });
    await share(["PRESCRIPTIONS"]);
    const request = await ask(old.id);
    const record = newRecordSchema.parse({
      ...common,
      type: "PRESCRIPTION",
      title: "Cholesterol",
    });
    const { id } = await answer(request.id, record);
    expect(
      await db.medicalRecord.findUniqueOrThrow({
        where: { id: id! },
        include: { prescription: true },
      }),
    ).toMatchObject({
      title: "Cholesterol",
      doctorId: doctor.doctorId,
      source: "DOCTOR",
      // The form has no time, so the visit keeps its own.
      occurredAt: old.occurredAt,
      supersedesId: old.id,
      amendmentReason: REASON,
      createdById: doctor.userId,
      prescription: { prescriberDoctorId: doctor.doctorId },
    });
    expect(await getRecord(patient.actor, id!)).toMatchObject({
      previousId: old.id,
      prescription: {
        notes: "After food",
        items: [{ drugName: "Atorvastatin", durationDays: 30 }],
      },
      canCorrect: "by-asking",
    });
    expect(
      await db.amendmentRequest.findUniqueOrThrow({
        where: { id: request.id },
      }),
    ).toMatchObject({ status: "ACCEPTED", resultingRecordId: id });
    expect((await getActions()).slice(0, 2)).toEqual([
      ["RECORD_VIEWED", old.id, doctor.userId],
      ["RECORD_AMENDED", id, doctor.userId],
    ]);
    await expect(answer(request.id, null)).rejects.toMatchObject(NOT_FOUND);
  });

  it("is only from that doctor, with an active consent (TEST-02)", async () => {
    const { id } = await createDoctorRecord();
    const request = await ask(id);
    const tryAnswer = (actor = doctor.actor) =>
      expect(answer(request.id, note(), actor)).rejects.toMatchObject(
        NOT_FOUND,
      );
    await tryAnswer();
    await db.consent.delete({
      where: { id: (await share(["VISITS"], new Date(0.5e12))).id },
    });
    await share(["LABS"]);
    await tryAnswer();
    await tryAnswer(otherDoctor.actor);
    await tryAnswer(patient.actor);
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("keeps a restricted record encrypted and private notes private (PRIV-02)", async () => {
    const old = await createDoctorRecord({
      sensitivity: "RESTRICTED",
      scope: "MENTAL_HEALTH",
      detailsEnc: encrypt("Anxeity"),
      clinicalNote: {
        create: { privateNoteEnc: encrypt("Only for the doctor") },
      },
    });
    await share(["MENTAL_HEALTH"]);
    const request = await ask(old.id);
    const { id } = await answer(request.id, note({ details: "Anxiety" }));

    const saved = await db.medicalRecord.findUniqueOrThrow({
      where: { id: id! },
      include: { clinicalNote: true, supersedes: true },
    });
    expect(saved).toMatchObject({
      sensitivity: "RESTRICTED",
      scope: "MENTAL_HEALTH",
    });
    expect(JSON.stringify(saved)).not.toMatch(/Anxi|Wrong name/);
    expect(saved.clinicalNote?.privateNoteEnc).toMatch(/^v1:/);
    const { reason } = await db.amendmentRequest.findFirstOrThrow();
    expect(reason).toMatch(/^v1:/);

    const shown = await getRecord(patient.actor, id!);
    expect(shown).toMatchObject({
      details: "Anxiety",
      correction: { reason: REASON },
    });
    expect(JSON.stringify(shown)).not.toMatch(/private|v1:/i);
  });
});
