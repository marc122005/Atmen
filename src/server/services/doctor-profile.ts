import "server-only";

import { TRPCError } from "@trpc/server";

import type { ClinicDetails } from "~/schemas/auth";
import type { DoctorFees, DoctorProfileUpdate } from "~/schemas/doctor";
import { db } from "~/server/db";
import type { Actor, Transaction } from "~/server/lib/audit";
import { forgetSlots } from "~/server/services/availability";
import { forgetDirectory } from "~/server/services/doctor-directory";
import { createClinic, findClinicProblem } from "~/server/services/sign-up";
import { Prisma } from "../../../generated/prisma/client";

const badRequest = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

/** The doctor who is signed in. */
export async function getOwnDoctorId(
  { actorUserId }: Pick<Actor, "actorUserId">,
  tx: Transaction = db,
) {
  const doctor = actorUserId
    ? await tx.doctor.findUnique({
        where: { userId: actorUserId },
        select: { id: true },
      })
    : null;
  if (!doctor) throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
  return doctor.id;
}

/** The clinics someone works in. Their branches are the places where a doctor can see patients. */
export const listWorkplaces = (userId: string, tx: Transaction = db) =>
  tx.clinicMember.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { id: "asc" },
    select: {
      memberRole: true,
      clinic: {
        select: {
          id: true,
          nameAr: true,
          nameEn: true,
          verificationStatus: true,
          branches: {
            orderBy: [{ isMain: "desc" }, { id: "asc" }],
            select: {
              id: true,
              name: true,
              addressLine: true,
              area: { select: { nameAr: true, nameEn: true } },
            },
          },
        },
      },
    },
  });

/** What patients see about a doctor, for the doctor to change. */
export async function getDoctorProfile(actor: Actor) {
  const id = await getOwnDoctorId(actor);
  const [{ user, specialties, ...doctor }, workplaces] = await Promise.all([
    db.doctor.findUniqueOrThrow({
      where: { id },
      select: {
        title: true,
        yearsExperience: true,
        bioAr: true,
        bioEn: true,
        feeInClinicPiasters: true,
        feeTelehealthPiasters: true,
        autoConfirmBookings: true,
        licenseNumber: true,
        verificationStatus: true,
        user: { select: { name: true } },
        specialties: {
          orderBy: [{ isPrimary: "desc" }, { specialtyId: "asc" }],
          select: { specialtyId: true },
        },
      },
    }),
    listWorkplaces(actor.actorUserId!),
  ]);
  return {
    ...doctor,
    name: user.name,
    /** The main one first. */
    specialtyIds: specialties.map(({ specialtyId }) => specialtyId),
    workplaces: workplaces.map(({ memberRole, clinic }) => ({
      ...clinic,
      isOwner: memberRole === "OWNER",
    })),
  };
}

export async function updateDoctorProfile(
  actor: Actor,
  {
    specialtyId,
    otherSpecialtyId,
    title,
    bioAr,
    bioEn,
    yearsExperience,
  }: DoctorProfileUpdate,
) {
  const doctorId = await getOwnDoctorId(actor);
  const specialtyIds = [specialtyId, otherSpecialtyId].filter(
    (id) => id !== null,
  );
  const known = await db.specialty.count({
    where: { id: { in: specialtyIds } },
  });
  if (known !== specialtyIds.length) throw badRequest("INVALID_SPECIALTY");

  await db.$transaction(async (tx) => {
    // First, so two saves at once wait for each other.
    await tx.doctor.update({
      where: { id: doctorId },
      data: {
        title: title || null,
        bioAr: bioAr || null,
        bioEn: bioEn || null,
        yearsExperience,
      },
      select: { id: true },
    });
    await tx.doctorSpecialty.deleteMany({ where: { doctorId } });
    await tx.doctorSpecialty.createMany({
      data: specialtyIds.map((id) => ({
        doctorId,
        specialtyId: id,
        isPrimary: id === specialtyId,
      })),
    });
  });
  await forgetDirectory();
}

/** Without a fee for video visits, patients can't book them. */
export async function updateDoctorFees(
  actor: Actor,
  { inClinic, telehealth, acceptsVideo }: DoctorFees,
) {
  const doctorId = await getOwnDoctorId(actor);
  await db.doctor.update({
    where: { id: doctorId },
    data: {
      feeInClinicPiasters: inClinic,
      feeTelehealthPiasters: acceptsVideo ? telehealth : null,
    },
    select: { id: true },
  });
  // Without a fee there are no video visits to book.
  await Promise.all([forgetDirectory(), forgetSlots(doctorId)]);
}

export async function setAutoConfirm(actor: Actor, isOn: boolean) {
  await db.doctor.update({
    where: { id: await getOwnDoctorId(actor) },
    data: { autoConfirmBookings: isOn },
    select: { id: true },
  });
}

/**
 * A doctor's private clinic. They become its owner and stay a doctor (docs/decisions.md #2). An admin
 * checks its license, like that of any other clinic.
 */
export async function registerOwnClinic(actor: Actor, details: ClinicDetails) {
  const doctorId = await getOwnDoctorId(actor);
  const problem = await findClinicProblem(details);
  if (problem) throw badRequest(problem);
  const userId = actor.actorUserId!;
  try {
    await db.$transaction(async (tx) => {
      // One at a time, or two clicks would make two clinics.
      await tx.$queryRaw`SELECT id FROM doctors WHERE id = ${doctorId}::uuid FOR UPDATE`;
      if (await tx.clinic.count({ where: { ownerUserId: userId } }))
        throw new TRPCError({ code: "CONFLICT", message: "ALREADY_OWNER" });
      await createClinic(tx, userId, details);
    });
  } catch (error) {
    const isTaken =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    throw isTaken ? badRequest("LICENSE_TAKEN") : error;
  }
}
