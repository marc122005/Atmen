import { beforeEach, describe, expect, it } from "vitest";

import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { Prisma } from "../../../generated/prisma/client";
import { RecordScope } from "../../../generated/prisma/enums";

import {
  listDoctorPatients,
  listPeopleToAsk,
  listSharedFamilyHistory,
  listSharedRecords,
  openPatientFile,
} from "./doctor-patients";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND", message: "NOT_FOUND" };
const PAGE = { limit: 20 };

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  doctor = await createTestDoctor("doctor");
});

const share = (
  scopes: RecordScope[],
  {
    days = 10,
    patientId = patient.patientId,
    ...data
  }: { days?: number } & Partial<Prisma.ConsentUncheckedCreateInput> = {},
) =>
  db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.doctorId,
      requestedById: doctor.userId,
      status: "ACTIVE",
      scopes,
      startsAt: new Date(0),
      expiresAt: daysAfter(new Date(), days),
      ...data,
    },
  });

const addRecord = (
  data: Pick<
    Prisma.MedicalRecordUncheckedCreateInput,
    "type" | "scope" | "title"
  > &
    Partial<Prisma.MedicalRecordUncheckedCreateInput>,
) =>
  db.medicalRecord.create({
    data: {
      patientId: patient.patientId,
      occurredAt: new Date("2026-01-10T10:00:00Z"),
      source: "PATIENT_UPLOAD",
      createdById: patient.userId,
      ...data,
    },
  });

const book = (data: Partial<Prisma.AppointmentUncheckedCreateInput> = {}) =>
  db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId: patient.patientId,
      bookedById: patient.userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status: "CONFIRMED",
      startsAt: new Date("2026-09-21T10:00:00Z"),
      endsAt: new Date("2026-09-21T10:30:00Z"),
      ...data,
    },
  });

const addFile = async () => {
  await addRecord({ type: "LAB_REPORT", scope: "LABS", title: "Blood sugar" });
  await addRecord({ type: "IMAGING", scope: "IMAGING", title: "Chest scan" });
  await addRecord({
    type: "ALLERGY",
    scope: "ALLERGIES",
    title: "Penicillin",
    allergy: {
      create: {
        allergen: "Penicillin",
        category: "DRUG",
        severity: "SEVERE",
        isActive: true,
      },
    },
  });
  await addRecord({
    type: "MEDICATION",
    scope: "MEDICATIONS",
    title: "Atorvastatin",
    medication: { create: { drugName: "Atorvastatin", isActive: true } },
  });
  await db.familyHistoryEntry.create({
    data: {
      patientId: patient.patientId,
      relationship: "PARENT",
      conditionName: "Diabetes",
      createdById: patient.userId,
    },
  });
};

const EVERY_READ = {
  open: (actor = doctor.actor) => openPatientFile(actor, patient.patientId),
  records: (actor = doctor.actor) =>
    listSharedRecords(actor, {
      ...PAGE,
      patientId: patient.patientId,
      scopes: ["LABS"],
    }),
  familyHistory: (actor = doctor.actor) =>
    listSharedFamilyHistory(actor, patient.patientId),
};

describe("a patient's file (TEST-02)", () => {
  it.each(Object.entries(EVERY_READ))(
    "refuses %s without a consent that works now, and logs it",
    async (_name, read) => {
      await addFile();
      const all = Object.values(RecordScope);
      await expect(read()).rejects.toMatchObject(NOT_FOUND);

      const { id } = await share(all, { days: -1 });
      await expect(read()).rejects.toMatchObject(NOT_FOUND);
      await db.consent.update({
        where: { id },
        data: { status: "REVOKED", expiresAt: daysAfter(new Date(), 5) },
      });
      await expect(read()).rejects.toMatchObject(NOT_FOUND);

      await db.consent.update({ where: { id }, data: { status: "ACTIVE" } });
      await expect(read()).resolves.toBeTruthy();
      const other = await createTestDoctor("other");
      await expect(read(other.actor)).rejects.toMatchObject(NOT_FOUND);
      await db.doctor.update({
        where: { id: doctor.doctorId },
        data: { verificationStatus: "PENDING" },
      });
      await expect(read()).rejects.toMatchObject(NOT_FOUND);

      const log = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } });
      expect(
        log.map(({ metadata }) => (metadata as { allowed: boolean }).allowed),
      ).toEqual([false, false, false, true, false, false]);
    },
  );

  it("never gives scans to a doctor who only has labs", async () => {
    await addFile();
    await share(["LABS"]);
    const read = (scopes: RecordScope[]) =>
      listSharedRecords(doctor.actor, {
        ...PAGE,
        patientId: patient.patientId,
        scopes,
      });
    expect((await read(["LABS"])).items).toMatchObject([
      { title: "Blood sugar" },
    ]);
    await expect(read(["IMAGING"])).rejects.toMatchObject(NOT_FOUND);
    // Not a part of it either.
    await expect(read(["LABS", "IMAGING"])).rejects.toMatchObject(NOT_FOUND);

    const file = await openPatientFile(doctor.actor, patient.patientId);
    expect(file).toMatchObject({
      name: "patient",
      scopes: ["LABS"],
      allergies: null,
      medicines: null,
    });
    expect(JSON.stringify(file)).not.toMatch(/Penicillin|Atorvastatin/);
  });

  it("starts with the allergies and medicines that are shared", async () => {
    await addFile();
    await share(["ALLERGIES", "MEDICATIONS"]);
    expect(
      await openPatientFile(doctor.actor, patient.patientId),
    ).toMatchObject({
      allergies: [{ allergen: "Penicillin", severity: "SEVERE" }],
      medicines: [{ drugName: "Atorvastatin" }],
    });
  });
});

describe("listDoctorPatients", () => {
  const list = (input: object = {}) =>
    listDoctorPatients(doctor.actor, { ...PAGE, ...input });

  const addDiagnosis = () =>
    addRecord({
      type: "DIAGNOSIS",
      scope: "DIAGNOSES",
      title: "Hypertension",
      diagnosis: { create: { name: "Hypertension", clinicalStatus: "ACTIVE" } },
    });

  it("shows the condition only when diagnoses are shared, and logs reading it", async () => {
    await addDiagnosis();
    const { id } = await share(["LABS"]);
    expect((await list()).items).toMatchObject([
      { name: "patient", condition: null, sharesDiagnoses: false },
    ]);
    expect((await list({ search: "hyper" })).items).toEqual([]);
    expect(await db.auditLog.count()).toBe(0);

    await db.consent.update({
      where: { id },
      data: { scopes: ["DIAGNOSES"] },
    });
    expect((await list({ search: "hyper" })).items).toMatchObject([
      { condition: "Hypertension" },
    ]);
    expect(await db.auditLog.count()).toBe(1);
  });

  it("finds by name and MRN, what ends soon and who came this month", async () => {
    const other = await createTestPatient("someone");
    await share(["LABS"], { days: 2 });
    await share(["LABS"], { days: 20, patientId: other.patientId });
    const now = new Date();
    await book({
      patientId: other.patientId,
      status: "COMPLETED",
      startsAt: now,
      endsAt: new Date(now.getTime() + 60_000),
    });
    const names = async (input?: object) =>
      (await list(input)).items.map(({ name }) => name);
    expect(await names()).toEqual(["patient", "someone"]);
    expect(await names({ search: "MRN-some" })).toEqual(["someone"]);
    expect(await names({ search: "PATIENT" })).toEqual(["patient"]);
    expect(await names({ filter: "endingSoon" })).toEqual(["patient"]);
    expect(await names({ filter: "seenThisMonth" })).toEqual(["someone"]);
    expect((await list()).items[1]?.lastVisitAt).toEqual(now);
  });

  it("leaves out access that ended and other doctors' patients", async () => {
    await share(["LABS"], { days: -1 });
    const other = await createTestDoctor("other");
    await share(["LABS"], { granteeDoctorId: other.doctorId });
    expect((await list()).items).toEqual([]);
  });
});

describe("listPeopleToAsk", () => {
  it("only has patients with a visit who don't share anything yet", async () => {
    await createTestPatient("stranger");
    expect(await listPeopleToAsk(doctor.actor)).toEqual([]);
    const { id } = await book();
    expect(await listPeopleToAsk(doctor.actor)).toEqual([
      { patientId: patient.patientId, name: "patient", isWaiting: false },
    ]);
    const consent = await share(["LABS"], {
      status: "REQUESTED",
      startsAt: null,
      expiresAt: null,
    });
    expect(await listPeopleToAsk(doctor.actor)).toMatchObject([
      { isWaiting: true },
    ]);
    await db.consent.update({
      where: { id: consent.id },
      data: {
        status: "ACTIVE",
        startsAt: new Date(),
        expiresAt: daysAfter(new Date(), 1),
      },
    });
    expect(await listPeopleToAsk(doctor.actor)).toEqual([]);
    await db.consent.delete({ where: { id: consent.id } });
    await db.appointment.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    expect(await listPeopleToAsk(doctor.actor)).toEqual([]);
  });
});
