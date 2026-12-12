import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";

import { setupTestDatabase } from "./database";

setupTestDatabase();

let userId: string;
let doctorId: string;
let patientId: string;

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "user@example.test", role: "DOCTOR" },
  });
  userId = user.id;
  const doctor = await db.doctor.create({
    data: { userId, licenseNumber: "TEST-1" },
  });
  doctorId = doctor.id;
  const patient = await db.patient.create({
    data: {
      mrn: "MRN-1",
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById: userId,
    },
  });
  patientId = patient.id;
});

const createRecord = (data: object = {}) =>
  db.medicalRecord.create({
    data: {
      patientId,
      type: "PRESCRIPTION",
      scope: "PRESCRIPTIONS",
      occurredAt: new Date("2026-09-21T10:00:00Z"),
      title: "Test",
      source: "DOCTOR",
      createdById: userId,
      ...data,
    },
  });

const createAppointment = (data: object = {}) =>
  db.appointment.create({
    data: {
      doctorId,
      patientId,
      bookedById: userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      startsAt: new Date("2026-09-21T10:00:00Z"),
      endsAt: new Date("2026-09-21T10:30:00Z"),
      ...data,
    },
  });

const createConsent = () =>
  db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctorId,
      requestedById: userId,
      scopes: ["LABS"],
    },
  });

const createInvoice = async (data: object = {}) => {
  const clinic = await db.clinic.upsert({
    where: { licenseNumber: "CLINIC-1" },
    update: {},
    create: {
      ownerUserId: userId,
      nameAr: "عيادة",
      nameEn: "Clinic",
      licenseNumber: "CLINIC-1",
    },
  });
  return db.invoice.create({
    data: {
      clinicId: clinic.id,
      number: "1",
      subtotalPiasters: 1,
      totalPiasters: 1,
      createdById: userId,
      ...data,
    },
  });
};

const deletedInDatabase = async (table: string) => {
  const [row] = await db.$queryRawUnsafe<[{ count: number }]>(
    `SELECT count(*)::int AS count FROM ${table} WHERE deleted_at IS NOT NULL`,
  );
  return row.count;
};

describe("soft delete (DATA-05)", () => {
  it("hides a deleted row from every kind of query, but keeps it", async () => {
    const { id } = await createRecord();
    expect(await db.medicalRecord.delete({ where: { id } })).toMatchObject({
      id,
    });

    const where = { id };
    expect(await db.medicalRecord.findUnique({ where })).toBeNull();
    expect(await db.medicalRecord.findFirst()).toBeNull();
    expect(await db.medicalRecord.findMany()).toEqual([]);
    expect(await db.medicalRecord.count()).toBe(0);
    expect(
      await db.medicalRecord.groupBy({ by: ["type"], _count: true }),
    ).toEqual([]);
    for (const write of [
      () => db.medicalRecord.delete({ where }),
      () =>
        db.medicalRecord.update({
          where,
          data: { status: "ENTERED_IN_ERROR" },
        }),
    ])
      await expect(write()).rejects.toMatchObject({ code: "P2025" });

    expect(await deletedInDatabase("medical_records")).toBe(1);
  });

  it("works the same for appointments, invoices and consents", async () => {
    await createAppointment();
    await createInvoice();
    await createConsent();

    expect(await db.appointment.deleteMany()).toEqual({ count: 1 });
    expect(await db.invoice.deleteMany({ where: { number: "2" } })).toEqual({
      count: 0,
    });
    expect(await db.invoice.deleteMany({ where: { number: "1" } })).toEqual({
      count: 1,
    });
    expect(await db.consent.deleteMany()).toEqual({ count: 1 });

    expect(await db.appointment.count()).toBe(0);
    expect(await db.invoice.count()).toBe(0);
    expect(await db.consent.count()).toBe(0);
    for (const table of ["appointments", "invoices", "consents"])
      expect(await deletedInDatabase(table)).toBe(1);
  });

  it("hides a prescription together with its record", async () => {
    const { id } = await createRecord({
      prescription: {
        create: { prescriberDoctorId: doctorId, issuedAt: new Date() },
      },
    });
    const where = { recordId: id };
    expect(await db.prescription.findUnique({ where })).not.toBeNull();
    await db.medicalRecord.delete({ where: { id } });
    expect(await db.prescription.findUnique({ where })).toBeNull();
    expect(await db.prescription.findMany()).toEqual([]);
  });

  it("hides deleted rows that are loaded through another one", async () => {
    const { id } = await createRecord();
    await createRecord({ title: "Kept" });
    await createAppointment();
    await db.medicalRecord.delete({ where: { id } });
    await db.appointment.deleteMany();

    const patient = await db.patient.findUniqueOrThrow({
      where: { id: patientId },
      include: {
        medicalRecords: true,
        appointments: { where: { doctorId } },
        _count: { select: { medicalRecords: true, appointments: true } },
      },
    });
    expect(patient.medicalRecords).toMatchObject([{ title: "Kept" }]);
    expect(patient.appointments).toEqual([]);
    expect(patient._count).toEqual({ medicalRecords: 1, appointments: 0 });

    const doctor = await db.doctor.findFirstOrThrow({
      select: { user: { select: { medicalRecordsCreated: true } } },
    });
    expect(doctor.user.medicalRecordsCreated).toHaveLength(1);
  });

  it("can still find and restore a deleted row when asked to", async () => {
    const { id } = await createRecord();
    await db.medicalRecord.delete({ where: { id } });
    const where = { id, deletedAt: { not: null } };
    expect(await db.medicalRecord.count({ where })).toBe(1);
    await db.medicalRecord.update({ where, data: { deletedAt: null } });
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("is undone with its transaction", async () => {
    const { id } = await createRecord();
    await expect(
      db.$transaction(async (tx) => {
        await tx.medicalRecord.delete({ where: { id } });
        expect(await tx.medicalRecord.count()).toBe(0);
        throw new Error("undo");
      }),
    ).rejects.toThrow("undo");
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("lets a deleted row's unique values be used again", async () => {
    const key = { idempotencyKey: "same" };
    const original = await createRecord();
    const correction = { supersedesId: original.id, amendmentReason: "Typo" };
    for (const [create, remove] of [
      [() => createAppointment(key), () => db.appointment.deleteMany()],
      [() => createInvoice(), () => db.invoice.deleteMany()],
      [
        () => createRecord(correction),
        () =>
          db.medicalRecord.deleteMany({ where: { supersedesId: original.id } }),
      ],
    ] as const) {
      await create();
      await remove();
      await create();
    }
    await expect(createInvoice()).rejects.toMatchObject({ code: "P2002" });
    await expect(createRecord(correction)).rejects.toMatchObject({
      code: "P2002",
    });
  });
});
