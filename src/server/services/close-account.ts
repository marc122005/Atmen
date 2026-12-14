import "server-only";

import { TRPCError } from "@trpc/server";
import { isAPIError } from "better-auth/api";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { giveBackAttempt, takeAttempt } from "~/server/lib/ratelimit";
import { closeUser } from "~/server/services/account";
import { endAllConsents } from "~/server/services/consent";
import { endFamilySharing } from "~/server/services/family";
import { notFound } from "~/server/services/medical-record";
import { cancelAllVisits } from "~/server/services/visits";

async function isPassword(password: string, headers: Headers) {
  try {
    await auth.api.verifyPassword({ body: { password }, headers });
    return true;
  } catch (error) {
    if (isAPIError(error) && error.body?.code === "INVALID_PASSWORD")
      return false;
    throw error;
  }
}

/**
 * A patient closes their account (PRIV-07). Nothing is deleted: they are signed out everywhere, everyone
 * they shared their file with loses it, and the file is locked until an admin opens the account again.
 * Either all of it happens or none. Asks for the password, so nobody can do this on a phone left open.
 */
export async function closeOwnAccount(
  actor: Actor,
  password: string,
  headers: Headers,
): Promise<void> {
  const userId = actor.actorUserId;
  if (!userId || actor.actorRole !== "PATIENT") throw notFound();
  if (!(await takeAttempt("close-account", [userId])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_ATTEMPTS",
    });
  if (!(await isPassword(password, headers)))
    throw new TRPCError({ code: "BAD_REQUEST", message: "INVALID_PASSWORD" });
  await giveBackAttempt("close-account", [userId]);

  await db.$transaction(async (tx) => {
    const [patient] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM patients WHERE user_id = ${userId}::uuid FOR UPDATE`;
    if (!patient) throw notFound();
    await cancelAllVisits(tx, actor);
    const entries = [
      ...(await endAllConsents(tx, actor, patient.id)),
      ...(await endFamilySharing(tx, actor, patient.id)),
    ];
    await closeUser(tx, { userId, patientId: patient.id }, actor, entries);
  });
}
