import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { daysAfter } from "~/lib/time";
import { type DoctorRecord, doctorRecordSchema } from "~/schemas/doctor-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { decrypt } from "~/server/lib/encryption";
import * as pdf from "~/server/pdf/prescription";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { RecordScope } from "../../../generated/prisma/enums";

import { printPrescription, writeRecord } from "./doctor-records";
import { addRecord, getRecord, listRecords } from "./medical-record";
import { exportRecords } from "./record-export";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
});

const share = (scopes: RecordScope[], to = doctor) =>
  db.consent.create({
    data: {
      patientId: patient.patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: to.doctorId,
      requestedById: to.userId,
      status: "ACTIVE",
      scopes,
      startsAt: new Date(0),
      expiresAt: daysAfter(new Date(), 5),
    },
  });

const write = (record: DoctorRecord, actor = doctor.actor) =>
  writeRecord(actor, { patientId: patient.patientId, record });

const DIAGNOSIS = {
  type: "DIAGNOSIS",
  title: "High cholesterol",
  clinicalStatus: "CHRONIC",
  details: "LDL 142",
  isMentalHealth: false,
} satisfies DoctorRecord;
const PRESCRIPTION = {
  type: "PRESCRIPTION",
  items: [
    {
      drugName: "Atorvastatin",
      strength: "20 mg",
      dose: "1 tablet",
      frequency: "Every night",
      durationDays: 30,
      instructions: "",
    },
    {
      drugName: "أسبرين",
      strength: "",
      dose: "قرص",
      frequency: "مرة في اليوم",
      durationDays: null,
      instructions: "بعد الأكل",
    },
  ],
  notes: "Less fat",
} satisfies DoctorRecord;
const NOTE = {
  type: "VISIT_NOTE",
  title: "Follow-up",
  details: "Feels better",
  privateNote: "Seems worried about money",
  isMentalHealth: false,
} satisfies DoctorRecord;

describe("writing in a patient's file", () => {
  it.each([
    ["DIAGNOSES", DIAGNOSIS],
    ["PRESCRIPTIONS", PRESCRIPTION],
    ["VISITS", NOTE],
    ["MENTAL_HEALTH", { ...NOTE, isMentalHealth: true }],
  ] as const)(
    "needs a consent for %s that works now (TEST-02)",
    async (scope, record) => {
      await expect(write(record)).rejects.toMatchObject(NOT_FOUND);
      const { id } = await share(["LABS"]);
      await expect(write(record)).rejects.toMatchObject(NOT_FOUND);
      const change = (data: object) =>
        db.consent.update({ where: { id }, data });
      await change({ scopes: [scope], expiresAt: new Date() });
      await expect(write(record)).rejects.toMatchObject(NOT_FOUND);
      await change({ expiresAt: daysAfter(new Date(), 1), status: "REVOKED" });
      await expect(write(record)).rejects.toMatchObject(NOT_FOUND);
      await expect(write(record, patient.actor)).rejects.toMatchObject(
        NOT_FOUND,
      );
      expect(await db.medicalRecord.count()).toBe(0);

      await change({ status: "ACTIVE" });
      const { id: recordId } = await write(record);
      expect(
        await db.auditLog.findMany({ where: { action: "RECORD_CREATED" } }),
      ).toMatchObject([
        {
          actorUserId: doctor.userId,
          patientId: patient.patientId,
          resourceId: recordId,
          metadata: { scopes: [scope] },
        },
      ]);
    },
  );

  it("puts a prescription in the patient's timeline, from the doctor and the visit", async () => {
    await share(["PRESCRIPTIONS"]);
    const { id: appointmentId } = await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        patientId: patient.patientId,
        bookedById: patient.userId,
        visitType: "TELEHEALTH",
        source: "PATIENT_APP",
        status: "IN_PROGRESS",
        startsAt: new Date("2026-09-21T10:00:00Z"),
        endsAt: new Date("2026-09-21T10:30:00Z"),
      },
    });
    const { id } = await write(PRESCRIPTION);
    expect(
      await db.medicalRecord.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      createdById: doctor.userId,
      doctorId: doctor.doctorId,
      appointmentId,
      source: "DOCTOR",
    });
    const { items } = await listRecords(patient.actor, { limit: 20 });
    expect(items).toMatchObject([
      { id, title: "Atorvastatin 20 mg, أسبرين", doctorName: "doctor" },
    ]);
    expect((await getRecord(patient.actor, id)).prescription).toMatchObject({
      notes: "Less fat",
      items: [
        { drugName: "Atorvastatin", strength: "20 mg", durationDays: 30 },
        { drugName: "أسبرين", strength: null, durationDays: null },
      ],
    });
  });

  it("encrypts the private note, and only its doctor reads it (PRIV-02)", async () => {
    await share(["VISITS"]);
    const { id } = await write(NOTE);
    const { privateNoteEnc } = await db.clinicalNote.findUniqueOrThrow({
      where: { recordId: id },
    });
    expect(privateNoteEnc).toMatch(/^v1:/);
    expect(decrypt(privateNoteEnc!)).toBe(NOTE.privateNote);

    expect(await getRecord(doctor.actor, id)).toMatchObject({
      details: NOTE.details,
      privateNote: NOTE.privateNote,
    });
    const other = await createTestDoctor("other");
    await share(["VISITS"], other);
    const shown = [
      await getRecord(patient.actor, id),
      await getRecord(other.actor, id),
      await listRecords(patient.actor, { limit: 20 }),
      await listRecords(patient.actor, { limit: 20, search: "worried" }),
    ];
    expect(shown[0]).toMatchObject({ details: NOTE.details });
    expect(JSON.stringify(shown)).not.toMatch(/private|worried|v1:/i);
    const { pdf: file } = await exportRecords(patient.actor, { locale: "en" });
    expect(file).toBeTruthy();
  });

  it("keeps mental health encrypted and away from a diagnoses consent", async () => {
    await share(["MENTAL_HEALTH", "DIAGNOSES"]);
    const { id } = await write({ ...DIAGNOSIS, isMentalHealth: true });
    const row = await db.medicalRecord.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      scope: "MENTAL_HEALTH",
      sensitivity: "RESTRICTED",
      summary: null,
    });
    expect(row.detailsEnc).toMatch(/^v1:/);
    expect(await getRecord(patient.actor, id)).toMatchObject({
      details: "LDL 142",
    });
    const other = await createTestDoctor("other");
    await share(["DIAGNOSES"], other);
    await expect(getRecord(other.actor, id)).rejects.toMatchObject(NOT_FOUND);
  });

  it("refuses a prescription without a dose or how often", () => {
    const [item] = PRESCRIPTION.items;
    for (const items of [
      [],
      [{ ...item, dose: " " }],
      [{ ...item, frequency: "" }],
      [{ ...item, durationDays: 0 }],
    ])
      expect(
        doctorRecordSchema.safeParse({ ...PRESCRIPTION, items }).success,
      ).toBe(false);
  });
});

describe("printing a prescription", () => {
  it("has the doctor's details, for whoever may read it", async () => {
    await share(["PRESCRIPTIONS"]);
    const { id: recordId } = await write(PRESCRIPTION);
    const render = vi.spyOn(pdf, "renderPrescriptionPdf");
    for (const { actor } of [doctor, patient])
      for (const locale of ["ar", "en"] as const) {
        const file = await printPrescription(actor, { recordId, locale });
        expect(Buffer.from(file.pdf, "base64").subarray(0, 5).toString()).toBe(
          "%PDF-",
        );
      }
    expect(render.mock.lastCall![0]).toMatchObject({
      doctor: { name: "doctor", licenseNumber: "doctor" },
      patient: { fullName: "patient", mrn: "MRN-patient" },
      items: [{ drugName: "Atorvastatin" }, { drugName: "أسبرين" }],
    });
    expect(
      await db.auditLog.count({ where: { action: "RECORD_EXPORTED" } }),
    ).toBe(4);

    const others = [
      await createTestDoctor("other"),
      await createTestPatient("someone"),
    ];
    for (const { actor } of others)
      await expect(
        printPrescription(actor, { recordId, locale: "en" }),
      ).rejects.toMatchObject(NOT_FOUND);

    vi.spyOn(audit, "writeAudit").mockRejectedValue(new Error("failed"));
    await expect(
      printPrescription(doctor.actor, { recordId, locale: "en" }),
    ).rejects.toThrow("failed");
  });

  it("isn't there for what a patient copied from paper", async () => {
    const { id: recordId } = await addRecord(patient.actor, {
      record: {
        type: "PRESCRIPTION",
        title: "Old one",
        date: "2026-03-10",
        details: "",
        fileIds: [],
      },
    });
    await expect(
      printPrescription(patient.actor, { recordId, locale: "en" }),
    ).rejects.toMatchObject(NOT_FOUND);
  });
});
