import "server-only";

import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import {
  type DoctorPatientsInput,
  ENDING_SOON_DAYS,
  type SharedRecordsInput,
} from "~/schemas/doctor-patient";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { assertConsent, isActiveConsent } from "~/server/services/consent";
import { getOwnDoctorId } from "~/server/services/doctor-profile";
import {
  containing,
  findRecords,
  notFound,
} from "~/server/services/medical-record";
import type { Prisma } from "../../../generated/prisma/client";
import { RecordScope } from "../../../generated/prisma/enums";

/** The patients who share their file with a doctor, and what the doctor can read in it. */

const WEEK_DAYS = 7;
const MAX_PEOPLE_TO_ASK = 200;

/** The patient really came. */
const SEEN = {
  status: { in: ["CHECKED_IN", "IN_PROGRESS", "COMPLETED"] },
} satisfies Prisma.AppointmentWhereInput;

const CURRENT_DIAGNOSIS = {
  scope: "DIAGNOSES",
  status: "ACTIVE",
  deletedAt: null,
} satisfies Prisma.MedicalRecordWhereInput;

const PERSON = {
  fullName: true,
  mrn: true,
  sex: true,
  dateOfBirth: true,
} satisfies Prisma.PatientSelect;

/** How many patients share records with the doctor, and how many of those end within a week. */
export async function countSharing(actor: Actor) {
  const where = {
    granteeDoctorId: await getOwnDoctorId(actor),
    ...isActiveConsent(),
  };
  const soon = daysAfter(new Date(), WEEK_DAYS);
  const [total, expiringSoon] = await Promise.all([
    db.consent.count({ where }),
    db.consent.count({
      where: { AND: [where, { expiresAt: { lte: soon } }] },
    }),
  ]);
  return { total, expiringSoon };
}

/**
 * The patients who share something with the doctor now. The ones whose access ends first come first. The
 * condition is part of the file, so it is only there with a consent for diagnoses, and reading it is in
 * the patient's audit log.
 */
export async function listDoctorPatients(
  actor: Actor,
  { filter, search, ...page }: DoctorPatientsInput,
) {
  const doctorId = await getOwnDoctorId(actor);
  const now = new Date();
  const monthStart = fromCairoLocal(
    `${toCairo(now).date.slice(0, 7)}-01`,
    "00:00",
  );
  const text = search ? containing(search) : null;
  const rows = await db.consent.findMany({
    ...pageArgs(page),
    where: {
      AND: [
        { granteeDoctorId: doctorId, ...isActiveConsent() },
        filter === "endingSoon"
          ? { expiresAt: { lte: daysAfter(now, ENDING_SOON_DAYS) } }
          : {},
        filter === "seenThisMonth"
          ? {
              patient: {
                appointments: {
                  some: {
                    ...SEEN,
                    doctorId,
                    deletedAt: null,
                    startsAt: { gte: monthStart },
                  },
                },
              },
            }
          : {},
        text
          ? {
              OR: [
                { patient: { fullName: text } },
                { patient: { mrn: text } },
                {
                  scopes: { has: "DIAGNOSES" },
                  patient: {
                    medicalRecords: {
                      some: { ...CURRENT_DIAGNOSIS, diagnosis: { name: text } },
                    },
                  },
                },
              ],
            }
          : {},
      ],
    },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      patientId: true,
      scopes: true,
      expiresAt: true,
      patient: { select: PERSON },
    },
  });
  const { items, nextCursor } = toPage(rows, page);

  const withDiagnoses = items
    .filter(({ scopes }) => scopes.includes("DIAGNOSES"))
    .map(({ patientId }) => patientId);
  for (const patientId of withDiagnoses)
    await assertConsent({ actor, patientId, scope: "DIAGNOSES" });
  const [diagnoses, visits] = await Promise.all([
    db.medicalRecord.findMany({
      where: {
        ...CURRENT_DIAGNOSIS,
        patientId: { in: withDiagnoses },
        diagnosis: { clinicalStatus: { in: ["ACTIVE", "CHRONIC"] } },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      distinct: ["patientId"],
      select: { patientId: true, diagnosis: { select: { name: true } } },
    }),
    db.appointment.groupBy({
      by: ["patientId"],
      where: {
        ...SEEN,
        doctorId,
        deletedAt: null,
        patientId: { in: items.map(({ patientId }) => patientId) },
      },
      _max: { startsAt: true },
    }),
  ]);
  const ofPatient =
    (patientId: string) => (row: { patientId: string | null }) =>
      row.patientId === patientId;
  return {
    items: items.map(({ patientId, scopes, expiresAt, patient }) => ({
      patientId,
      name: patient.fullName,
      sex: patient.sex,
      dateOfBirth: patient.dateOfBirth,
      /** The newest one that isn't over. Null when there is none, or it isn't shared. */
      condition: diagnoses.find(ofPatient(patientId))?.diagnosis?.name ?? null,
      sharesDiagnoses: scopes.includes("DIAGNOSES"),
      expiresAt: expiresAt!,
      lastVisitAt: visits.find(ofPatient(patientId))?._max.startsAt ?? null,
    })),
    nextCursor,
  };
}

/** Who the doctor can ask for access: patients with an appointment who don't share anything now. */
export async function listPeopleToAsk(actor: Actor) {
  const granteeDoctorId = await getOwnDoctorId(actor);
  const patients = await db.patient.findMany({
    where: {
      appointments: {
        some: {
          doctorId: granteeDoctorId,
          deletedAt: null,
          status: { notIn: ["CANCELLED", "DECLINED"] },
        },
      },
      consents: { none: { granteeDoctorId, ...isActiveConsent() } },
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    take: MAX_PEOPLE_TO_ASK,
    select: {
      id: true,
      fullName: true,
      consents: {
        where: { granteeDoctorId, status: "REQUESTED" },
        select: { id: true },
      },
    },
  });
  return patients.map(({ id, fullName, consents }) => ({
    patientId: id,
    name: fullName,
    /** Asked already, and not answered yet. */
    isWaiting: consents.length > 0,
  }));
}

/**
 * The top of a patient's file: who they are, what they share, and what matters before anything else.
 * Opening it is in the audit log, also when it is refused. Allergies and medicines are null when they
 * aren't shared, and then they are never read.
 */
export async function openPatientFile(actor: Actor, patientId: string) {
  const granteeDoctorId = await getOwnDoctorId(actor);
  const consent = await db.consent.findFirst({
    where: { patientId, granteeDoctorId, ...isActiveConsent() },
    select: {
      scopes: true,
      expiresAt: true,
      patient: { select: PERSON },
    },
  });
  await assertConsent({
    actor,
    patientId,
    scope: consent?.scopes ?? Object.values(RecordScope),
  });
  if (!consent) throw notFound();
  const { scopes, expiresAt, patient } = consent;

  const current = { patientId, status: "ACTIVE" } as const;
  const [allergies, medicines] = await Promise.all([
    scopes.includes("ALLERGIES")
      ? db.medicalRecord.findMany({
          where: {
            ...current,
            scope: "ALLERGIES",
            allergy: { isActive: true },
          },
          // The worst first.
          orderBy: [{ allergy: { severity: "desc" } }, { id: "desc" }],
          select: {
            id: true,
            allergy: {
              select: { allergen: true, severity: true, reaction: true },
            },
          },
        })
      : null,
    scopes.includes("MEDICATIONS")
      ? db.medicalRecord.findMany({
          where: {
            ...current,
            scope: "MEDICATIONS",
            medication: { isActive: true },
          },
          orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            medication: {
              select: { drugName: true, dose: true, frequency: true },
            },
          },
        })
      : null,
  ]);
  return {
    name: patient.fullName,
    mrn: patient.mrn,
    sex: patient.sex,
    dateOfBirth: patient.dateOfBirth,
    scopes,
    expiresAt: expiresAt!,
    allergies:
      allergies?.map(({ id, allergy }) => ({ id, ...allergy! })) ?? null,
    medicines:
      medicines?.map(({ id, medication }) => ({ id, ...medication! })) ?? null,
  };
}

/** Records from the parts of a file that the doctor asks for. All of those must be shared. */
export async function listSharedRecords(
  actor: Actor,
  { patientId, scopes, ...input }: SharedRecordsInput,
) {
  await assertConsent({ actor, patientId, scope: scopes });
  return findRecords(actor, { patientId, scope: { in: scopes } }, input);
}

export async function listSharedFamilyHistory(actor: Actor, patientId: string) {
  await assertConsent({ actor, patientId, scope: "FAMILY_HISTORY" });
  return db.familyHistoryEntry.findMany({
    where: { patientId },
    orderBy: { id: "asc" },
    select: { id: true, relationship: true, conditionName: true, notes: true },
  });
}
