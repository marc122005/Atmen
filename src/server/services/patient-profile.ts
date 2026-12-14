import "server-only";

import { TRPCError } from "@trpc/server";

import type { ProfileUpdate } from "~/schemas/patient";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { takeAttempt } from "~/server/lib/ratelimit";
import { deleteStoredFile } from "~/server/lib/storage";
import { getViewUrl, setAvatar } from "~/server/services/file";
import {
  getPatientIdentity,
  savePatientIdentity,
} from "~/server/services/patient";
import { Prisma } from "../../../generated/prisma/client";

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** The first 7 digits only say when someone was born, which is on the same page. */
export const maskNationalId = (nationalId: string) =>
  nationalId.slice(0, 7) + "•".repeat(nationalId.length - 7);

/** The patient's own details. The whole national ID never leaves the server. */
export async function getProfile(actor: Actor) {
  if (!actor.actorUserId) throw notFound();
  const patient = await db.patient.findUnique({
    where: { userId: actor.actorUserId },
    select: {
      id: true,
      fullName: true,
      dateOfBirth: true,
      sex: true,
      governorate: true,
      user: { select: { email: true, image: true } },
    },
  });
  if (!patient?.user) throw notFound();
  const { nationalId, phone } = await getPatientIdentity(patient.id);
  const { email, image } = patient.user;
  return {
    name: patient.fullName,
    email,
    phone,
    maskedNationalId: nationalId && maskNationalId(nationalId),
    dateOfBirth: patient.dateOfBirth.toISOString().slice(0, 10),
    sex: patient.sex,
    governorate: patient.governorate,
    avatarUrl: image && (await getViewUrl(actor, image)).url,
  };
}

export async function updateProfile(
  { actorUserId: userId }: Actor,
  {
    name,
    phone,
    dateOfBirth,
    sex,
    governorate,
    nationalId,
    avatarFileId,
  }: ProfileUpdate,
) {
  if (!userId) throw notFound();
  // The answer shows whether a number has an account, so nobody may try many of them.
  if (nationalId && !(await takeAttempt("national-id", [userId])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_ATTEMPTS",
    });

  let oldAvatar: string | null = null;
  try {
    oldAvatar = await db.$transaction(async (tx) => {
      const { id } = await tx.patient.update({
        where: { userId },
        data: {
          fullName: name,
          dateOfBirth: new Date(dateOfBirth),
          sex,
          governorate,
        },
        select: { id: true },
      });
      await savePatientIdentity(
        id,
        { phone, nationalId: nationalId || undefined },
        tx,
      );
      await tx.user.update({
        where: { id: userId },
        data: { name },
        select: { id: true },
      });
      return avatarFileId ? setAvatar(tx, userId, avatarFileId) : null;
    });
  } catch (error) {
    // Nothing else that is saved here has to be unique.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new TRPCError({ code: "CONFLICT", message: "NATIONAL_ID_TAKEN" });
    throw error;
  }
  if (oldAvatar) await deleteStoredFile("AVATAR", oldAvatar);
}
