import "server-only";

import { randomInt } from "node:crypto";

import { toCairo } from "~/lib/time";
import type { ClinicDetails, SignUp } from "~/schemas/auth";
import { db } from "~/server/db";
import type { Transaction } from "~/server/lib/audit";
import { blindIndex, decrypt, encrypt } from "~/server/lib/encryption";
import { logger } from "~/server/lib/logger";
import { isLicenseUsable, saveLicense } from "~/server/services/file";
import { getPlatformSettings } from "~/server/services/platform-settings";
import { Prisma } from "../../../generated/prisma/client";

type Doctor = Extract<SignUp, { accountType: "DOCTOR" }>;
type Patient = Extract<SignUp, { accountType: "PATIENT" }>;

export type SignUpProblem =
  | "EMAIL_TAKEN"
  | "LICENSE_TAKEN"
  | "LICENSE_FILE_EXPIRED"
  | "INVALID_SIGN_UP"
  | "SIGN_UP_CLOSED";

/** Patients, doctors and clinics are all users, so this covers every kind of account. */
export const isEmailTaken = async (email: string) =>
  (await db.user.count({ where: { email: email.toLowerCase() } })) > 0;

/**
 * What is wrong with a sign-up that has the right form, or null. It says when an email has an account
 * (docs/decisions.md #18). The limit on sign-ups keeps that from being used to try out many addresses.
 */
export async function findSignUpProblem(
  signUp: SignUp,
): Promise<SignUpProblem | null> {
  if (await isEmailTaken(signUp.email)) return "EMAIL_TAKEN";
  if (signUp.accountType === "PATIENT") {
    const { patientSignUp } = await getPlatformSettings();
    return patientSignUp ? null : "SIGN_UP_CLOSED";
  }
  if (signUp.accountType === "CLINIC") return findClinicProblem(signUp);
  const { licenseNumber, licenseFile, specialtyId } = signUp;
  const [specialty, taken] = await Promise.all([
    db.specialty.count({ where: { id: specialtyId } }),
    db.doctor.count({ where: { licenseNumber } }),
  ]);
  if (!specialty) return "INVALID_SIGN_UP";
  return taken ? "LICENSE_TAKEN" : findFileProblem(licenseFile);
}

/** The same for a clinic, also when a doctor registers their own. */
export async function findClinicProblem({
  licenseNumber,
  licenseFile,
  areaId,
}: ClinicDetails): Promise<SignUpProblem | null> {
  const [area, taken] = await Promise.all([
    db.area.count({ where: { id: areaId } }),
    db.clinic.count({ where: { licenseNumber } }),
  ]);
  if (!area) return "INVALID_SIGN_UP";
  return taken ? "LICENSE_TAKEN" : findFileProblem(licenseFile);
}

const findFileProblem = async (licenseFile: string) =>
  (await isLicenseUsable(licenseFile)) ? null : "LICENSE_FILE_EXPIRED";

/** Saves what a new user told us about themselves, in the transaction that creates the user. */
export async function createProfile(
  tx: Transaction,
  userId: string,
  signUp: SignUp,
) {
  if (signUp.accountType === "PATIENT")
    return createPatient(tx, userId, signUp);
  if (signUp.accountType === "DOCTOR") return createDoctor(tx, userId, signUp);
  return createClinic(tx, userId, signUp);
}

/** The 13th digit of an Egyptian national ID is odd for men and even for women. */
export const getSex = (nationalId: string) =>
  Number(nationalId[12]) % 2 === 1 ? "MALE" : "FEMALE";

/** Random, because a counter would show how many patients there are. */
export const createMrn = () =>
  `MRN-${toCairo(new Date()).date.slice(0, 4)}-${String(randomInt(10 ** 8)).padStart(8, "0")}`;

async function createPatient(
  tx: Transaction,
  userId: string,
  { name, nationalId, phone, dateOfBirth }: Patient,
) {
  await tx.patient.create({
    data: {
      userId,
      createdById: userId,
      mrn: createMrn(),
      fullName: name,
      // Its hash is added by claimNationalId.
      nationalIdEnc: encrypt(nationalId),
      phoneEnc: encrypt(phone),
      phoneHash: blindIndex(phone, "digits"),
      dateOfBirth: new Date(dateOfBirth),
      sex: getSex(nationalId),
    },
    select: { id: true },
  });
}

async function createDoctor(
  tx: Transaction,
  userId: string,
  { licenseNumber, licenseFile, specialtyId }: Doctor,
) {
  const licenseFileId = await saveLicense(tx, userId, licenseFile);
  await tx.doctor.create({
    data: {
      userId,
      licenseNumber,
      specialties: { create: { specialtyId, isPrimary: true } },
      verificationRequests: {
        create: { subjectType: "DOCTOR", licenseFileId },
      },
    },
    select: { id: true },
  });
}

/** A clinic that waits for its license to be checked. `userId` becomes its owner. */
export async function createClinic(
  tx: Transaction,
  userId: string,
  {
    clinicNameAr,
    clinicNameEn,
    licenseNumber,
    licenseFile,
    areaId,
    addressLine,
  }: ClinicDetails,
) {
  const area = await tx.area.findUniqueOrThrow({
    where: { id: areaId },
    select: { nameAr: true },
  });
  const licenseFileId = await saveLicense(tx, userId, licenseFile);
  await tx.clinic.create({
    data: {
      ownerUserId: userId,
      nameAr: clinicNameAr,
      nameEn: clinicNameEn,
      licenseNumber,
      members: {
        create: {
          userId,
          memberRole: "OWNER",
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      },
      branches: {
        create: { name: area.nameAr, areaId, addressLine, isMain: true },
      },
      verificationRequests: {
        create: { subjectType: "CLINIC", licenseFileId },
      },
    },
    select: { id: true },
  });
}

/**
 * Makes a national ID count as this patient's own. Only done once the email is confirmed, so nobody can
 * block someone else's number, or find out if it has an account, by typing it in the sign-up form.
 * If another file already has it, the hash stays empty and the patient can still use their account.
 */
export async function claimNationalId(userId: string) {
  const patient = await db.patient.findUnique({
    where: { userId },
    select: { id: true, nationalIdEnc: true, nationalIdHash: true },
  });
  if (!patient?.nationalIdEnc || patient.nationalIdHash) return;
  try {
    await db.patient.update({
      where: { id: patient.id },
      data: {
        nationalIdHash: blindIndex(decrypt(patient.nationalIdEnc), "digits"),
      },
      select: { id: true },
    });
  } catch (error) {
    const isTaken =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    if (!isTaken) throw error;
    logger.warn({ patientId: patient.id }, "national ID already used");
  }
}
