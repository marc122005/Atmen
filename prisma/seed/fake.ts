import { faker } from "@faker-js/faker";
import { addDays } from "date-fns";

import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import type { AppointmentStatus } from "../../generated/prisma/enums";
import { cairoSlots, toCairo } from "../../src/lib/time";
import {
  CASES,
  CLINICS,
  DOCTOR_SPECIALTIES,
  FAMILY_NAMES,
  FEMALE_NAMES,
  MALE_NAMES,
} from "./fake-data";

const PATIENT_COUNT = 30;
const ADMIN_EMAIL = "admin@example.test";
/** Every doctor works Sunday to Thursday, 17:00 to 21:00. */
const WORK_DAYS = [0, 1, 2, 3, 4];
const WORK_HOURS = { startTime: "17:00", endTime: "21:00", slotMinutes: 30 };

type Slot = { startsAt: Date; endsAt: Date };
type Tx = Prisma.TransactionClient;

const pick = <T>(list: readonly T[]) => faker.helpers.arrayElement(list);
const number = (prefix: string, index: number) =>
  `${prefix}-${String(index + 1).padStart(5, "0")}`;

const fullName = (sex: "MALE" | "FEMALE") =>
  // An Egyptian full name is the person's own name, then the father's and the family's.
  [
    pick(sex === "MALE" ? MALE_NAMES : FEMALE_NAMES),
    pick(MALE_NAMES),
    pick(FAMILY_NAMES),
  ].join(" ");

/** The `count` working days before (-1) or after (1) today, closest first, as slots. */
function workingDays(count: number, direction: 1 | -1) {
  const days: Slot[][] = [];
  for (let offset = 1; days.length < count; offset++) {
    const { date, weekday } = toCairo(addDays(new Date(), offset * direction));
    if (WORK_DAYS.includes(weekday))
      days.push(cairoSlots({ date, ...WORK_HOURS }));
  }
  return days;
}

/**
 * 1 admin, 10 approved doctors, 2 clinics with branches, and 30 patients with records, consents and
 * appointments. Nobody can sign in yet: passwords come with task 2.1. Phones and national IDs stay
 * empty, because they may only be stored encrypted (task 1.8).
 * All or nothing, and does nothing the second time. Returns whether it added anything.
 */
export async function seedFakeData(db: PrismaClient) {
  if (await db.user.findUnique({ where: { email: ADMIN_EMAIL } })) return false;
  // The same people every time.
  faker.seed(1);

  await db.$transaction(
    async (tx) => {
      const admin = await tx.user.create({
        data: {
          name: "مدير تجريبي",
          email: ADMIN_EMAIL,
          emailVerified: true,
          role: "ADMIN",
          status: "APPROVED",
        },
      });
      const clinics = [];
      for (const index of CLINICS.keys())
        clinics.push(await createClinic(tx, index, admin.id));

      const doctors = [];
      for (const [index, slug] of DOCTOR_SPECIALTIES.entries()) {
        const clinic = clinics[index % clinics.length]!;
        const branchId =
          clinic.branchIds[
            Math.floor(index / clinics.length) % clinic.branchIds.length
          ]!;
        const place = { clinicId: clinic.id, branchId };
        doctors.push(await createDoctor(tx, index, slug, place, admin.id));
      }

      const past = workingDays(PATIENT_COUNT, -1);
      const future = workingDays(PATIENT_COUNT, 1);
      for (let index = 0; index < PATIENT_COUNT; index++) {
        // A day of its own for each patient, so no doctor is booked twice.
        await createPatient(tx, index, doctors[index % doctors.length]!, {
          past: pick(past[index]!),
          future: pick(future[index]!),
        });
      }
    },
    { timeout: 60_000 },
  );
  return true;
}

async function createClinic(tx: Tx, index: number, adminId: string) {
  const { areas, ...names } = CLINICS[index]!;
  const owner = await tx.user.create({
    data: {
      name: fullName("MALE"),
      email: `clinic${index + 1}@example.test`,
      emailVerified: true,
      role: "CLINIC_OWNER",
      status: "APPROVED",
    },
  });
  const clinic = await tx.clinic.create({
    data: {
      ...names,
      ownerUserId: owner.id,
      licenseNumber: number("DEMO-CLINIC", index),
      verificationStatus: "APPROVED",
      verifiedAt: new Date(),
      verifiedById: adminId,
      members: {
        create: {
          userId: owner.id,
          memberRole: "OWNER",
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      },
    },
  });

  const branchIds = [];
  for (const [position, slug] of areas.entries()) {
    const area = await tx.area.findFirstOrThrow({ where: { slug } });
    const branch = await tx.clinicBranch.create({
      data: {
        clinicId: clinic.id,
        areaId: area.id,
        name: `فرع ${area.nameAr}`,
        addressLine: `${faker.number.int({ min: 1, max: 99 })} شارع تجريبي`,
        isMain: position === 0,
      },
    });
    branchIds.push(branch.id);
  }
  return { id: clinic.id, branchIds };
}

type Place = { clinicId: string; branchId: string };
type Doctor = Place & { id: string; userId: string };

async function createDoctor(
  tx: Tx,
  index: number,
  specialtySlug: string,
  place: Place,
  adminId: string,
): Promise<Doctor> {
  const specialty = await tx.specialty.findUniqueOrThrow({
    where: { slug: specialtySlug },
  });
  const user = await tx.user.create({
    data: {
      name: fullName(index % 2 === 0 ? "MALE" : "FEMALE"),
      email: `doctor${index + 1}@example.test`,
      emailVerified: true,
      role: "DOCTOR",
      status: "APPROVED",
    },
  });
  const clock = (time: string) => new Date(`1970-01-01T${time}:00Z`);
  const doctor = await tx.doctor.create({
    data: {
      userId: user.id,
      licenseNumber: number("DEMO-DOCTOR", index),
      yearsExperience: faker.number.int({ min: 3, max: 30 }),
      // Whole steps of 50 pounds.
      feeInClinicPiasters: faker.number.int({ min: 4, max: 12 }) * 5_000,
      feeTelehealthPiasters: faker.number.int({ min: 3, max: 8 }) * 5_000,
      verificationStatus: "APPROVED",
      verifiedAt: new Date(),
      verifiedById: adminId,
      specialties: { create: { specialtyId: specialty.id, isPrimary: true } },
      availabilityRules: {
        createMany: {
          data: WORK_DAYS.map((weekday) => ({
            ...place,
            visitType: "IN_CLINIC" as const,
            weekday,
            startTime: clock(WORK_HOURS.startTime),
            endTime: clock(WORK_HOURS.endTime),
            slotMinutes: WORK_HOURS.slotMinutes,
            validFrom: new Date("2026-01-01"),
          })),
        },
      },
    },
  });
  await tx.clinicMember.create({
    data: {
      clinicId: place.clinicId,
      userId: user.id,
      memberRole: "DOCTOR",
      status: "ACTIVE",
      defaultBranchId: place.branchId,
      joinedAt: new Date(),
    },
  });
  return { id: doctor.id, userId: user.id, ...place };
}

async function createPatient(
  tx: Tx,
  index: number,
  doctor: Doctor,
  visits: { past: Slot; future: Slot },
) {
  const sex = index % 2 === 0 ? "FEMALE" : "MALE";
  const name = fullName(sex);
  const user = await tx.user.create({
    data: {
      name,
      email: `patient${index + 1}@example.test`,
      emailVerified: true,
      role: "PATIENT",
      status: "APPROVED",
    },
  });
  const patient = await tx.patient.create({
    data: {
      userId: user.id,
      mrn: number("DEMO", index),
      fullName: name,
      dateOfBirth: faker.date.birthdate({ mode: "age", min: 18, max: 80 }),
      sex,
      bloodType: pick(["A_POS", "B_POS", "AB_POS", "O_POS", "O_NEG"] as const),
      governorate: pick(["CAIRO", "GIZA", "ALEXANDRIA"] as const),
      createdById: user.id,
    },
  });

  const booking = {
    doctorId: doctor.id,
    patientId: patient.id,
    clinicId: doctor.clinicId,
    branchId: doctor.branchId,
    visitType: "IN_CLINIC",
    source: "PATIENT_APP",
    bookedById: user.id,
  } as const;
  const visit = await tx.appointment.create({
    data: { ...booking, ...visits.past, status: "COMPLETED" },
  });
  await tx.appointment.create({
    data: {
      ...booking,
      ...visits.future,
      status: index % 3 === 0 ? "REQUESTED" : "CONFIRMED",
    },
  });

  await createRecords(tx, index, patient.id, doctor, {
    appointmentId: visit.id,
    occurredAt: visits.past.startsAt,
  });
  await tx.consent.create({
    data: {
      patientId: patient.id,
      granteeType: "DOCTOR",
      granteeDoctorId: doctor.id,
      requestedById: doctor.userId,
      scopes: ["DIAGNOSES", "LABS", "PRESCRIPTIONS", "ALLERGIES"],
      purpose: "متابعة",
      ...consentState(index, user.id),
    },
  });
}

/** Every kind of consent the app has to deal with, in turn. */
function consentState(index: number, patientUserId: string) {
  const now = new Date();
  const active = {
    status: "ACTIVE",
    respondedAt: now,
    startsAt: now,
    expiresAt: addDays(now, 30),
  } as const;
  const past = { startsAt: addDays(now, -40), expiresAt: addDays(now, -10) };
  return [
    active,
    { status: "REQUESTED" as const },
    { ...past, status: "EXPIRED" as const, respondedAt: past.startsAt },
    {
      ...active,
      status: "REVOKED" as const,
      revokedAt: now,
      revokedById: patientUserId,
    },
  ][index % 4]!;
}

async function createRecords(
  tx: Tx,
  index: number,
  patientId: string,
  doctor: Doctor,
  visit: { appointmentId: string; occurredAt: Date },
) {
  const { diagnosis, lab, drug } = CASES[index % CASES.length]!;
  const record = {
    ...visit,
    patientId,
    source: "DOCTOR",
    doctorId: doctor.id,
    clinicId: doctor.clinicId,
    createdById: doctor.userId,
  } as const;

  await tx.medicalRecord.create({
    data: {
      ...record,
      type: "DIAGNOSIS",
      scope: "DIAGNOSES",
      title: diagnosis.ar,
      diagnosis: {
        create: {
          name: diagnosis.ar,
          icd10Code: diagnosis.icd10,
          clinicalStatus: "CHRONIC",
        },
      },
    },
  });

  const { id: labReportId } = await tx.medicalRecord.create({
    data: {
      ...record,
      type: "LAB_REPORT",
      scope: "LABS",
      title: lab.title,
      labReport: {
        create: { labName: "معمل تجريبي", reportedAt: visit.occurredAt },
      },
    },
  });
  await tx.labResult.create({
    data: {
      labReportId,
      patientId,
      testName: lab.test,
      valueNumeric: lab.value,
      unit: lab.unit,
      refLow: lab.low,
      refHigh: lab.high,
      flag: lab.flag,
    },
  });

  await tx.medicalRecord.create({
    data: {
      ...record,
      type: "PRESCRIPTION",
      scope: "PRESCRIPTIONS",
      title: drug.name,
      prescription: {
        create: {
          prescriberDoctorId: doctor.id,
          issuedAt: visit.occurredAt,
          items: {
            create: {
              drugName: drug.name,
              dose: drug.dose,
              frequency: drug.frequency,
              durationDays: 30,
            },
          },
        },
      },
    },
  });

  if (index % 3 === 0)
    await tx.medicalRecord.create({
      data: {
        ...record,
        type: "ALLERGY",
        scope: "ALLERGIES",
        title: "حساسية من البنسلين",
        allergy: {
          create: {
            allergen: "Penicillin",
            category: "DRUG",
            severity: "SEVERE",
          },
        },
      },
    });
}

const BIG_COUNT = 100_000;
const BATCH_SIZE = 5_000;

/**
 * For `--big`: past appointments, to try queries on a large table (DATA-14). Fills every slot of every
 * doctor going back from today, so it never blocks a new booking. Returns how many were added.
 */
export async function seedManyAppointments(
  db: PrismaClient,
  count = BIG_COUNT,
) {
  if ((await db.appointment.count()) >= count) return 0;
  faker.seed(2);

  const doctors = await db.doctor.findMany({
    where: { licenseNumber: { startsWith: "DEMO-" } },
    include: { availabilityRules: { take: 1 } },
  });
  const patients = await db.patient.findMany({
    where: { mrn: { startsWith: "DEMO-" } },
  });
  const slotsPerDay =
    cairoSlots({ date: "2026-01-04", ...WORK_HOURS }).length * doctors.length;
  const days = workingDays(Math.ceil(count / slotsPerDay), -1);

  // None of these hold the doctor's time, so they can't clash with other appointments.
  const statuses: AppointmentStatus[] = ["COMPLETED", "CANCELLED", "NO_SHOW"];
  let batch: Prisma.AppointmentCreateManyInput[] = [];
  let added = 0;
  const save = async () => {
    await db.appointment.createMany({ data: batch });
    added += batch.length;
    batch = [];
  };

  for (const slot of days.flat())
    for (const doctor of doctors) {
      if (added + batch.length === count) break;
      const patient = pick(patients);
      batch.push({
        ...slot,
        doctorId: doctor.id,
        patientId: patient.id,
        clinicId: doctor.availabilityRules[0]?.clinicId,
        branchId: doctor.availabilityRules[0]?.branchId,
        visitType: "IN_CLINIC",
        source: "PATIENT_APP",
        bookedById: patient.createdById,
        status: pick(statuses),
      });
      if (batch.length === BATCH_SIZE) await save();
    }
  if (batch.length > 0) await save();
  return added;
}
