import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import type { Prisma } from "../../../generated/prisma/client";

import { setupTestDatabase } from "./database";

setupTestDatabase();

const NO_EDIT = /content never changes/;
const NO_DELETE = /never deleted/;

let nextNumber = 0;
let userId: string;
let patientId: string;
let doctorId: string;

const createPatient = async () => {
  const patient = await db.patient.create({
    data: {
      mrn: `MRN-${++nextNumber}`,
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById: userId,
    },
  });
  return patient.id;
};

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "doctor@example.test", role: "DOCTOR" },
  });
  userId = user.id;
  const doctor = await db.doctor.create({
    data: { userId, licenseNumber: "TEST-1" },
  });
  doctorId = doctor.id;
  patientId = await createPatient();
});

const createRecord = (
  data: Partial<Prisma.MedicalRecordUncheckedCreateInput> = {},
) =>
  db.medicalRecord.create({
    data: {
      patientId,
      type: "DIAGNOSIS",
      scope: "DIAGNOSES",
      occurredAt: new Date("2026-09-21T10:00:00Z"),
      title: "Original",
      source: "DOCTOR",
      createdById: userId,
      ...data,
    },
  });

const createFile = (storageKey = "test") =>
  db.file.create({
    data: {
      ownerUserId: userId,
      patientId,
      bucket: "records",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: 1,
      sha256: "test",
      purpose: "LAB_REPORT",
    },
  });

describe("medical records never change (DATA-06)", () => {
  it("refuses changing what a record says", async () => {
    const { id } = await createRecord();
    const changes: Prisma.MedicalRecordUncheckedUpdateInput[] = [
      { title: "Changed" },
      { summary: "Changed" },
      { detailsEnc: "Changed" },
      { occurredAt: new Date("2026-01-01") },
      { type: "ALLERGY" },
      { scope: "LABS" },
      { source: "PATIENT_UPLOAD" },
      { sensitivity: "RESTRICTED" },
      { patientId: await createPatient() },
      { doctorId },
    ];
    for (const data of changes)
      await expect(
        db.medicalRecord.update({ where: { id }, data }),
      ).rejects.toThrow(NO_EDIT);

    expect(
      await db.medicalRecord.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ title: "Original", summary: null });
  });

  it("allows a new status, verification and soft delete", async () => {
    const { id } = await createRecord();
    const now = new Date();
    for (const data of [
      { verifiedById: userId, verifiedAt: now },
      { status: "ENTERED_IN_ERROR" as const },
      { deletedAt: now },
    ])
      await expect(
        db.medicalRecord.update({ where: { id }, data }),
      ).resolves.toMatchObject(data);
  });

  it("refuses really deleting a record, even with raw SQL", async () => {
    const { id } = await createRecord();
    await expect(
      db.$executeRaw`DELETE FROM medical_records WHERE id = ${id}::uuid`,
    ).rejects.toThrow(NO_DELETE);
  });

  it("protects the details of every type too", async () => {
    const { id: recordId } = await createRecord();
    const file = await createFile();
    await db.diagnosis.create({
      data: { recordId, name: "Original", clinicalStatus: "ACTIVE" },
    });
    await db.labReport.create({ data: { recordId } });
    await db.labResult.create({
      data: {
        labReportId: recordId,
        patientId,
        testName: "HbA1c",
        valueNumeric: "5.6",
        flag: "NORMAL",
      },
    });
    await db.imagingStudy.create({ data: { recordId, modality: "CT" } });
    await db.prescription.create({
      data: { recordId, prescriberDoctorId: doctorId, issuedAt: new Date() },
    });
    await db.prescriptionItem.create({
      data: { prescriptionId: recordId, drugName: "Original" },
    });
    await db.allergy.create({
      data: {
        recordId,
        allergen: "Penicillin",
        category: "DRUG",
        severity: "SEVERE",
      },
    });
    await db.medication.create({ data: { recordId, drugName: "Original" } });
    await db.clinicalNote.create({ data: { recordId, noteText: "Original" } });
    await db.recordFile.create({ data: { recordId, fileId: file.id } });

    const changes = [
      () => db.diagnosis.updateMany({ data: { name: "Changed" } }),
      () => db.labReport.updateMany({ data: { labName: "Changed" } }),
      () => db.labResult.updateMany({ data: { valueNumeric: "9.9" } }),
      () => db.imagingStudy.updateMany({ data: { reportText: "Changed" } }),
      () => db.prescription.updateMany({ data: { notes: "Changed" } }),
      () => db.prescriptionItem.updateMany({ data: { dose: "Changed" } }),
      () => db.allergy.updateMany({ data: { isActive: false } }),
      () => db.medication.updateMany({ data: { isActive: false } }),
      () => db.clinicalNote.updateMany({ data: { noteText: "Changed" } }),
      () =>
        db.recordFile.updateMany({
          data: { createdAt: new Date("2020-01-01") },
        }),
    ];
    for (const change of changes)
      await expect(change()).rejects.toThrow(NO_EDIT);

    const deletes = [
      () => db.diagnosis.deleteMany(),
      () => db.labResult.deleteMany(),
      () => db.labReport.deleteMany(),
      () => db.imagingStudy.deleteMany(),
      () => db.medication.deleteMany(),
      () => db.prescriptionItem.deleteMany(),
      () => db.prescription.deleteMany(),
      () => db.allergy.deleteMany(),
      () => db.clinicalNote.deleteMany(),
      () => db.recordFile.deleteMany(),
    ];
    for (const remove of deletes)
      await expect(remove()).rejects.toThrow(NO_DELETE);
  });
});

describe("corrections (DATA-06)", () => {
  it("adds a new version and keeps the old one", async () => {
    const old = await createRecord();
    const corrected = await db.$transaction(async (tx) => {
      await tx.medicalRecord.update({
        where: { id: old.id },
        data: { status: "SUPERSEDED" },
      });
      return tx.medicalRecord.create({
        data: {
          patientId,
          type: old.type,
          scope: old.scope,
          occurredAt: old.occurredAt,
          title: "Corrected",
          source: old.source,
          createdById: userId,
          supersedesId: old.id,
          amendmentReason: "Typing mistake",
        },
        include: { supersedes: true },
      });
    });
    expect(corrected).toMatchObject({
      title: "Corrected",
      status: "ACTIVE",
      supersedes: { title: "Original", status: "SUPERSEDED" },
    });
  });

  it("needs a reason, and happens once per version", async () => {
    const { id: supersedesId } = await createRecord();
    await expect(createRecord({ supersedesId })).rejects.toThrow(
      /medical_records_correction_needs_reason/,
    );
    const correction = { supersedesId, amendmentReason: "Typing mistake" };
    await createRecord(correction);
    await expect(createRecord(correction)).rejects.toMatchObject({
      code: "P2002",
    });
  });
});

describe("patients are never mixed", () => {
  it("in corrections, lab results and correction requests", async () => {
    const { id: recordId } = await createRecord();
    await db.labReport.create({ data: { recordId } });
    const otherPatientId = await createPatient();

    const mixed = [
      () =>
        createRecord({
          patientId: otherPatientId,
          supersedesId: recordId,
          amendmentReason: "Typing mistake",
        }),
      () =>
        db.labResult.create({
          data: {
            labReportId: recordId,
            patientId: otherPatientId,
            testName: "HbA1c",
            flag: "NORMAL",
          },
        }),
      () =>
        db.amendmentRequest.create({
          data: {
            recordId,
            patientId: otherPatientId,
            requestedById: userId,
            reason: "Wrong date",
          },
        }),
    ];
    for (const create of mixed)
      await expect(create()).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("other rules", () => {
  it("keeps the summary of a restricted record out of plain text (PRIV-02)", async () => {
    await expect(
      createRecord({ sensitivity: "RESTRICTED", summary: "Plain text" }),
    ).rejects.toThrow(/medical_records_restricted_has_no_summary/);
    await createRecord({ sensitivity: "RESTRICTED", detailsEnc: "v1:a:b:c" });
  });

  it("stores each file once, with a real size", async () => {
    const { id } = await createFile("same");
    await expect(createFile("same")).rejects.toMatchObject({ code: "P2002" });
    await expect(
      db.file.update({ where: { id }, data: { sizeBytes: -1 } }),
    ).rejects.toThrow(/files_size_not_negative/);
  });

  it("links two different relatives, once", async () => {
    const link = (relativePatientId: string) =>
      db.familyLink.create({
        data: {
          patientId,
          relativePatientId,
          relationship: "CHILD",
          invitedById: userId,
        },
      });
    await expect(link(patientId)).rejects.toThrow(/family_links_two_people/);
    const childId = await createPatient();
    expect(await link(childId)).toMatchObject({
      status: "PENDING",
      proxyAccess: "NONE",
    });
    await expect(link(childId)).rejects.toMatchObject({ code: "P2002" });
  });
});
