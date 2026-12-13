import "server-only";

import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";
import { createTranslator } from "next-intl";

import { env } from "~/env";
import { BREAK_GLASS_MINUTES } from "~/lib/constants";
import { PORTALS } from "~/lib/portals";
import { minutesAfter } from "~/lib/time";
import type { OpenCardInput } from "~/schemas/break-glass";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { sendEmail } from "~/server/lib/email";
import { blindIndex } from "~/server/lib/encryption";
import { logger } from "~/server/lib/logger";
import { approvedDoctor } from "~/server/services/consent";
import { loadCard } from "~/server/services/emergency-card";
import { notFound } from "~/server/services/medical-record";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/**
 * Break-glass: a doctor opens an emergency card without the patient's consent (AUDIT-07 to 09). It shows
 * the card and nothing else: `assertConsent` doesn't know about it, so the file stays closed.
 */

const MESSAGES = { ar, en };

const isApprovedDoctor = async (userId: string) =>
  (await db.doctor.count({ where: approvedDoctor(userId) })) > 0;

const openAccess = (accessorUserId: string, patientId: string) => ({
  where: { accessorUserId, patientId, expiresAt: { gt: new Date() } },
  orderBy: { expiresAt: "desc" } as const,
  select: { id: true, expiresAt: true },
});

/** For the page behind the QR code: is it a real card, and has this doctor already opened it? */
export async function findCard(userId: string, token: string) {
  if (!(await isApprovedDoctor(userId))) return null;
  const card = await db.emergencyProfile.findUnique({
    where: { qrTokenHash: blindIndex(token) },
    select: { patientId: true },
  });
  if (!card) return null;
  const access = await db.breakGlassAccess.findFirst(
    openAccess(userId, card.patientId),
  );
  return { accessId: access?.id ?? null };
}

/**
 * Gives the doctor the card for an hour, tells the patient and the admins, and waits for an admin's
 * review. Someone who still has access gets the same one, so pressing twice doesn't count as two.
 */
export async function openCard(actor: Actor, { token, reason }: OpenCardInput) {
  const userId = actor.actorUserId;
  if (!userId || !(await isApprovedDoctor(userId))) throw notFound();

  const opened = await db.$transaction(async (tx) => {
    // One at a time for each card.
    const [card] = await tx.$queryRaw<{ patientId: string }[]>`
      SELECT patient_id AS "patientId" FROM emergency_profiles
      WHERE qr_token_hash = ${blindIndex(token)} FOR UPDATE`;
    if (!card) throw notFound();
    const { patientId } = card;
    const current = await tx.breakGlassAccess.findFirst(
      openAccess(userId, patientId),
    );
    if (current) return { ...current, patientId, email: null };

    const startedAt = new Date();
    const access = await tx.breakGlassAccess.create({
      data: {
        patientId,
        accessorUserId: userId,
        method: "QR",
        reason,
        startedAt,
        expiresAt: minutesAfter(startedAt, BREAK_GLASS_MINUTES),
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      select: { id: true, expiresAt: true },
    });
    const email = await addAlerts(tx, access.id, patientId, userId);
    await logAccess(actor, "BREAK_GLASS_OPENED", access.id, patientId, tx);
    return { ...access, patientId, email };
  });

  const { email } = opened;
  // The doctor doesn't wait for it.
  if (email) after(() => sendAlert(email));
  // Opening is in the log already. This is for opening again.
  else await logAccess(actor, "RECORD_VIEWED", opened.id, opened.patientId);
  return { accessId: opened.id, card: await getCard(opened) };
}

/** The same card again, until the time is over. Refused attempts are in the audit log too. */
export async function viewCard(actor: Actor, accessId: string) {
  const access = await db.breakGlassAccess.findUnique({
    where: { id: accessId },
    select: { patientId: true, accessorUserId: true, expiresAt: true },
  });
  if (!access || !actor.actorUserId) throw notFound();
  const allowed =
    access.accessorUserId === actor.actorUserId &&
    access.expiresAt > new Date() &&
    (await isApprovedDoctor(actor.actorUserId));
  // If this throws, nothing is shown (AUDIT-01).
  await logAccess(
    actor,
    "RECORD_VIEWED",
    accessId,
    access.patientId,
    undefined,
    allowed,
  );
  if (!allowed) throw notFound();
  return getCard(access);
}

const logAccess = (
  actor: Actor,
  action: "BREAK_GLASS_OPENED" | "RECORD_VIEWED",
  accessId: string,
  patientId: string,
  tx?: Transaction,
  allowed = true,
) =>
  writeAudit(
    {
      ...actor,
      action,
      patientId,
      resourceType: "break_glass_access",
      resourceId: accessId,
      metadata: { allowed },
    },
    tx,
  );

/** Each field by name, so something new on the patient's own page doesn't end up here by accident. */
async function getCard({
  patientId,
  expiresAt,
}: {
  patientId: string;
  expiresAt: Date;
}) {
  const { card } = await loadCard({ id: patientId });
  const { name, dateOfBirth, allergies, medicines, contacts, profile } = card;
  if (!profile) throw notFound();
  const { bloodType, resuscitationStatus, organDonor, conditions, verified } =
    profile;
  return {
    name,
    dateOfBirth,
    allergies,
    medicines,
    contacts,
    profile: {
      bloodType,
      resuscitationStatus,
      organDonor,
      conditions,
      verified,
    },
    expiresAt,
    /** For the browser, because the clock of a phone can be wrong. */
    msLeft: expiresAt.getTime() - Date.now(),
  };
}

/**
 * In the app, for the patient and every admin (AUDIT-09). Nobody can turn these off, so their preferences
 * are not read (JOB-06). Returns the email that still has to go out: null for a patient without an account.
 */
async function addAlerts(
  tx: Transaction,
  accessId: string,
  patientId: string,
  doctorUserId: string,
) {
  const doctor = await tx.user.findUniqueOrThrow({
    where: { id: doctorUserId },
    select: { name: true },
  });
  const { user } = await tx.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: { user: { select: { id: true, email: true, locale: true } } },
  });
  const admins = await tx.user.findMany({
    where: { role: "ADMIN", status: "APPROVED" },
    select: { id: true, locale: true },
  });
  const getAlert = (
    { id: userId, locale }: (typeof admins)[number],
    reader: "patient" | "admin",
  ) => {
    const t = createTranslator({
      locale,
      messages: MESSAGES[locale],
      namespace: "notifications.breakGlass",
    });
    return {
      userId,
      type: "BREAK_GLASS" as const,
      title: t(`${reader}.title`),
      body: t(`${reader}.body`, {
        name: doctor.name,
        minutes: BREAK_GLASS_MINUTES,
      }),
      data: { accessId },
    };
  };
  const inApp = {
    channel: "IN_APP",
    status: "SENT",
    sentAt: new Date(),
  } as const;

  await tx.notification.createMany({
    data: [
      ...admins.map((admin) => ({ ...getAlert(admin, "admin"), ...inApp })),
      ...(user ? [{ ...getAlert(user, "patient"), ...inApp }] : []),
    ],
  });
  if (!user) return null;
  const { id } = await tx.notification.create({
    data: { ...getAlert(user, "patient"), channel: "EMAIL" },
    select: { id: true },
  });
  return { id, to: user.email, locale: user.locale };
}

/** If it fails, the doctor still has the card and the patient still has the alert in the app. */
async function sendAlert({
  id,
  ...recipient
}: NonNullable<Awaited<ReturnType<typeof addAlerts>>>) {
  try {
    await sendEmail({
      ...recipient,
      template: "breakGlass",
      link: new URL(PORTALS.patient.access, env.BETTER_AUTH_URL).href,
    });
    await db.notification.update({
      where: { id },
      data: { status: "SENT", sentAt: new Date() },
      select: { id: true },
    });
  } catch (error) {
    logger.error({ err: error }, "break-glass email not sent");
    Sentry.captureException(error);
    await db.notification.update({
      where: { id },
      data: { status: "FAILED" },
      select: { id: true },
    });
  }
}
