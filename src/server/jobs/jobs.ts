import "server-only";

import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import { createNextAuditPartition } from "~/server/lib/audit";
import { notify } from "~/server/services/notifications";
import { notifyAboutVisit } from "~/server/services/visit-notifications";

const REMINDER_DAYS = 1;
const ENDING_SOON_DAYS = 3;

/**
 * Does the rest when one fails, then fails itself, so the next try only has the failed ones left.
 * One at a time, because the database has few connections.
 */
async function forEach<Item>(
  items: Item[],
  run: (item: Item) => Promise<void>,
) {
  const errors = [];
  for (const item of items) {
    try {
      await run(item);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length)
    throw new AggregateError(errors, "Some items failed", { cause: errors[0] });
}

/**
 * Only changes what is shown: assertConsent already refuses an expired consent (JOB-03).
 * In each job, the change and the notification are saved together, and only by the run that made the
 * change. So running a job twice, also at the same moment, tells nobody twice (JOB-01).
 */
async function expireConsents() {
  const isOver = { status: "ACTIVE", expiresAt: { lte: new Date() } } as const;
  const consents = await db.consent.findMany({
    where: isOver,
    select: { id: true, granteeDoctor: { select: { userId: true } } },
  });
  await forEach(consents, ({ id, granteeDoctor }) =>
    db.$transaction(async (tx) => {
      const { count } = await tx.consent.updateMany({
        where: { id, ...isOver },
        data: { status: "EXPIRED" },
      });
      if (!count || !granteeDoctor) return;
      await notify(tx, {
        userId: granteeDoctor.userId,
        event: "access.expired",
        data: { consentId: id },
      });
    }),
  );
}

async function sendAppointmentReminders() {
  const now = new Date();
  const visits = await db.appointment.findMany({
    where: {
      status: "CONFIRMED",
      startsAt: { gt: now, lte: daysAfter(now, REMINDER_DAYS) },
      reminderSentAt: null,
      // A walk-in patient of a clinic has no account to send it to.
      patientId: { not: null },
    },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      startsAt: true,
      updatedAt: true,
      bookedById: true,
      patient: { select: { userId: true } },
    },
  });
  await forEach(visits, ({ id, startsAt, updatedAt, bookedById, patient }) =>
    db.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        // Nothing is sent if the visit was cancelled or moved since it was read.
        where: { id, updatedAt, reminderSentAt: null },
        // `updatedAt` stays the same: to someone who has the visit open, nothing changed.
        data: { reminderSentAt: now, updatedAt },
      });
      if (!count) return;
      await notifyAboutVisit(tx, {
        // A child has no account, so whoever booked is told.
        userId: patient?.userId ?? bookedById,
        event: "reminder",
        appointmentId: id,
        startsAt,
      });
    }),
  );
}

async function tellAboutEndingConsents() {
  const now = new Date();
  const endsSoon = {
    status: "ACTIVE",
    expiresAt: { gt: now, lte: daysAfter(now, ENDING_SOON_DAYS) },
    expiryNoticeSentAt: null,
  } as const;
  const consents = await db.consent.findMany({
    where: endsSoon,
    select: {
      id: true,
      startsAt: true,
      expiresAt: true,
      granteeDoctor: { select: { userId: true } },
    },
  });
  // Access for a day or two ends soon from the start. The doctor knew that when it was given.
  const longer = consents.filter(
    ({ startsAt, expiresAt }) =>
      startsAt &&
      expiresAt &&
      daysAfter(startsAt, ENDING_SOON_DAYS) < expiresAt,
  );
  await forEach(longer, ({ id, expiresAt, granteeDoctor }) =>
    db.$transaction(async (tx) => {
      const { count } = await tx.consent.updateMany({
        where: { id, ...endsSoon },
        data: { expiryNoticeSentAt: now },
      });
      if (!count || !granteeDoctor) return;
      await notify(tx, {
        userId: granteeDoctor.userId,
        event: "access.ending",
        values: { when: expiresAt! },
        data: { consentId: id },
      });
    }),
  );
}

/** By the name in their address: /api/cron/<name>. When each one runs is in vercel.json (JOB-04). */
export const JOBS = {
  "expire-consents": expireConsents,
  "appointment-reminders": sendAppointmentReminders,
  "consents-ending-soon": tellAboutEndingConsents,
  "audit-partition": createNextAuditPartition,
} as const satisfies Record<string, () => Promise<void>>;
export type JobName = keyof typeof JOBS;

export const isJobName = (name: string): name is JobName =>
  Object.hasOwn(JOBS, name);
