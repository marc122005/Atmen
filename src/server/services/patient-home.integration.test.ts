import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { getPatientHome } from "~/server/services/patient-home";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { Prisma } from "../../../generated/prisma/client";

setupTestDatabase();

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;

beforeEach(async () => {
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
});

const addRecord = (
  data: Pick<Prisma.MedicalRecordUncheckedCreateInput, "type" | "scope"> &
    Partial<Prisma.MedicalRecordUncheckedCreateInput>,
  { patientId, userId } = patient,
) =>
  db.medicalRecord.create({
    data: {
      patientId,
      createdById: userId,
      title: "Record",
      source: "PATIENT_UPLOAD",
      occurredAt: new Date("2026-11-01"),
      ...data,
    },
  });

const addAllergy = (
  allergen: string,
  allergy: Partial<Prisma.AllergyUncheckedCreateWithoutRecordInput> = {},
  record: Partial<Prisma.MedicalRecordUncheckedCreateInput> = {},
  owner = patient,
) =>
  addRecord(
    {
      type: "ALLERGY",
      scope: "ALLERGIES",
      allergy: {
        create: { allergen, category: "DRUG", severity: "MILD", ...allergy },
      },
      ...record,
    },
    owner,
  );

async function addLab(date: string, values: Record<string, number>) {
  const { id } = await addRecord({
    type: "LAB_REPORT",
    scope: "LABS",
    occurredAt: new Date(date),
    labReport: { create: {} },
  });
  await db.labResult.createMany({
    data: Object.entries(values).map(([testName, valueNumeric], sortOrder) => ({
      labReportId: id,
      patientId: patient.patientId,
      testName,
      valueNumeric,
      unit: "%",
      flag: "NORMAL",
      sortOrder,
    })),
  });
}

describe("the patient's home", () => {
  it("is empty for a new patient", async () => {
    expect(await getPatientHome(patient.actor)).toEqual({
      allergies: [],
      medicines: [],
      results: [],
    });
  });

  it("shows allergies that count now, the worst first", async () => {
    await addAllergy("Dust");
    await addAllergy("Penicillin", { severity: "LIFE_THREATENING" });
    await addAllergy("Milk", { isActive: false });
    await addAllergy("Aspirin", {}, { status: "SUPERSEDED" });
    await addAllergy("Eggs", {}, { deletedAt: new Date() });
    await addAllergy("Nuts", {}, {}, other);
    const { allergies } = await getPatientHome(patient.actor);
    expect(allergies).toEqual(["Penicillin", "Dust"]);
  });

  it("shows only medicines that are still taken", async () => {
    for (const [drugName, isActive] of [
      ["Metformin", true],
      ["Aspirin", false],
    ] as const)
      await addRecord({
        type: "MEDICATION",
        scope: "MEDICATIONS",
        medication: { create: { drugName, isActive } },
      });
    const { medicines } = await getPatientHome(patient.actor);
    expect(medicines).toEqual(["Metformin"]);
  });

  it("shows the newest value of each test", async () => {
    await addLab("2026-10-01", { HbA1c: 6.4, LDL: 128 });
    await addLab("2026-11-18", { HbA1c: 5.8 });
    const { results } = await getPatientHome(patient.actor);
    expect(results).toMatchObject([
      { testName: "HbA1c", value: "5.8", occurredAt: new Date("2026-11-18") },
      { testName: "LDL", value: "128" },
    ]);
  });

  it("is only for patients", async () => {
    const doctor = await createTestDoctor("doctor");
    await expect(getPatientHome(doctor.actor)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
