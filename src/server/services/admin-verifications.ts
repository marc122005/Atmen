import "server-only";

import * as Sentry from "@sentry/nextjs";
import { TRPCError } from "@trpc/server";

import { BLOCKED_STATUSES } from "~/lib/account-status";
import { env } from "~/env";
import { ROUTES } from "~/lib/routes";
import type { Review, VerificationsInput } from "~/schemas/admin-verification";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { sendEmail } from "~/server/lib/email";
import { logger } from "~/server/lib/logger";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { createViewUrl } from "~/server/lib/storage";
import {
  forgetClinicDoctors,
  forgetDoctors,
} from "~/server/services/doctor-directory";
import { notify } from "~/server/services/notifications";
import type { VerificationStatus } from "../../../generated/prisma/enums";

/** Where a request can come from to get each answer. A wrong "no" can still become a "yes". */
const ALLOWED_FROM = {
  APPROVED: ["PENDING", "REJECTED", "REVOKED"],
  REJECTED: ["PENDING"],
  REVOKED: ["APPROVED"],
} as const satisfies Record<Review["decision"], VerificationStatus[]>;

const TEXTS = {
  APPROVED: { action: "LICENSE_APPROVED", event: "license.approved" },
  REJECTED: { action: "LICENSE_REJECTED", event: "license.rejected" },
  REVOKED: { action: "LICENSE_REVOKED", event: "license.revoked" },
} as const;

const EMAILS = {
  APPROVED: "licenseApproved",
  REJECTED: "licenseRejected",
  REVOKED: "licenseRevoked",
} as const;

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

export const countWaiting = () =>
  db.verificationRequest.count({ where: { status: "PENDING" } });

/** The newest first. */
export async function listVerifications({
  status,
  subject,
  search,
  ...page
}: VerificationsInput) {
  const contains = { contains: search, mode: "insensitive" } as const;
  const rows = await db.verificationRequest.findMany({
    ...pageArgs(page),
    where: {
      status,
      subjectType: subject,
      OR: search
        ? [
            { doctor: { licenseNumber: contains } },
            { doctor: { user: { name: contains } } },
            { clinic: { licenseNumber: contains } },
            { clinic: { nameAr: contains } },
            { clinic: { nameEn: contains } },
          ]
        : undefined,
    },
    orderBy: { id: "desc" },
    select: {
      id: true,
      subjectType: true,
      submittedAt: true,
      doctor: { select: { user: { select: { name: true } } } },
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(({ doctor, ...request }) => ({
      ...request,
      doctorName: doctor?.user.name ?? null,
    })),
    nextCursor,
  };
}

const person = { name: true, email: true, emailVerified: true } as const;

/** Everything to compare with the license. */
export async function getVerification(requestId: string) {
  const request = await db.verificationRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      subjectType: true,
      status: true,
      submittedAt: true,
      reviewedAt: true,
      reviewNotes: true,
      reviewedBy: { select: { name: true } },
      licenseFile: {
        select: { originalName: true },
      },
      doctor: {
        select: {
          licenseNumber: true,
          user: { select: person },
          specialties: {
            orderBy: { isPrimary: "desc" },
            select: { specialty: { select: { nameAr: true, nameEn: true } } },
          },
        },
      },
      clinic: {
        select: {
          licenseNumber: true,
          nameAr: true,
          nameEn: true,
          owner: { select: person },
          branches: {
            where: { isMain: true },
            select: {
              addressLine: true,
              area: { select: { nameAr: true, nameEn: true } },
            },
          },
        },
      },
    },
  });
  const subject = request?.doctor ?? request?.clinic;
  if (!request || !subject) throw notFound();
  const { doctor, clinic, reviewedBy, ...rest } = request;
  return {
    ...rest,
    reviewedByName: reviewedBy?.name ?? null,
    licenseNumber: subject.licenseNumber,
    /** The doctor, or the owner of the clinic. */
    person: (doctor?.user ?? clinic?.owner)!,
    specialties: doctor?.specialties.map(({ specialty }) => specialty) ?? [],
    clinic: clinic && {
      nameAr: clinic.nameAr,
      nameEn: clinic.nameEn,
      address: clinic.branches[0] ?? null,
    },
  };
}

/** A link to the license for 5 minutes. Each one is in the audit log (FILE-06). */
export async function getLicenseUrl(actor: Actor, requestId: string) {
  const request = await db.verificationRequest.findUnique({
    where: { id: requestId },
    select: { licenseFile: { select: { id: true, storageKey: true } } },
  });
  if (!request) throw notFound();
  // Before the link is made, so there is never one that is not in the log.
  await writeAudit({
    ...actor,
    action: "FILE_URL_ISSUED",
    resourceType: "file",
    resourceId: request.licenseFile.id,
    metadata: { allowed: true },
  });
  return {
    url: await createViewUrl("LICENSE", request.licenseFile.storageKey),
  };
}

/**
 * Says yes or no to a license, or takes it back later. The badge, the directory and every portal look at
 * these statuses on each request, so it works at once (UI-15).
 */
export async function reviewVerification(
  actor: Actor,
  review: Review,
): Promise<void> {
  const { requestId, decision } = review;
  const reason = "reason" in review ? review.reason : null;

  const { request, user } = await db.$transaction(async (tx) => {
    const { count } = await tx.verificationRequest.updateMany({
      where: { id: requestId, status: { in: [...ALLOWED_FROM[decision]] } },
      data: {
        status: decision,
        reviewedById: actor.actorUserId,
        reviewedAt: new Date(),
        reviewNotes: reason,
      },
    });
    const request = await tx.verificationRequest.findUnique({
      where: { id: requestId },
      select: { doctorId: true, clinicId: true },
    });
    if (!request) throw notFound();
    // Another admin was faster.
    if (!count)
      throw new TRPCError({ code: "CONFLICT", message: "ALREADY_REVIEWED" });

    return { request, user: await applyDecision(tx, actor, request, decision) };
  });
  const { doctorId, clinicId } = request;
  if (doctorId) await forgetDoctors({ id: doctorId });
  if (clinicId) await forgetClinicDoctors(clinicId);
  await sendDecision(user, decision);
}

/** What an answer changes: the badge, the account, and who hears about it. Returns whom to email. */
export async function applyDecision(
  tx: Transaction,
  actor: Actor,
  { doctorId, clinicId }: { doctorId: string | null; clinicId: string | null },
  decision: Review["decision"],
) {
  const isApproved = decision === "APPROVED";
  const data = {
    verificationStatus: decision,
    verifiedAt: isApproved ? new Date() : null,
    verifiedById: isApproved ? actor.actorUserId : null,
  };
  const userId = doctorId
    ? (
        await tx.doctor.update({
          where: { id: doctorId },
          data,
          select: { userId: true },
        })
      ).userId
    : (
        await tx.clinic.update({
          where: { id: clinicId! },
          data,
          select: { ownerUserId: true },
        })
      ).ownerUserId;
  // A doctor who owns a clinic keeps working when only the clinic is refused, and a suspended account
  // stays suspended.
  await tx.user.updateMany({
    where: {
      id: userId,
      role: doctorId ? "DOCTOR" : "CLINIC_OWNER",
      status: { notIn: [...BLOCKED_STATUSES] },
      // The owner of two clinics still has the other one.
      ...(!isApproved &&
        clinicId && {
          clinicsOwned: { none: { verificationStatus: "APPROVED" } },
        }),
    },
    data: { status: isApproved ? "APPROVED" : "REJECTED" },
  });
  const { action, event } = TEXTS[decision];
  await notify(tx, { userId, event });
  await writeAudit(
    {
      ...actor,
      action,
      resourceType: doctorId ? "doctor" : "clinic",
      resourceId: doctorId ?? clinicId,
    },
    tx,
  );
  return tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, locale: true },
  });
}

export async function sendDecision(
  user: Awaited<ReturnType<typeof applyDecision>>,
  decision: Review["decision"],
) {
  // They may not be able to open the app. If it fails, the decision still stands.
  try {
    await sendEmail({
      to: user.email,
      locale: user.locale,
      template: EMAILS[decision],
      link: new URL(ROUTES.start, env.BETTER_AUTH_URL).href,
    });
  } catch (error) {
    logger.error({ err: error }, "license email not sent");
    Sentry.captureException(error);
  }
}

/** Why someone's license was refused or taken back, for themself. */
export async function getRefusalReason(userId: string) {
  const request = await db.verificationRequest.findFirst({
    where: {
      status: { in: ["REJECTED", "REVOKED"] },
      OR: [{ doctor: { userId } }, { clinic: { ownerUserId: userId } }],
    },
    orderBy: { reviewedAt: "desc" },
    select: { reviewNotes: true },
  });
  return request?.reviewNotes ?? null;
}
