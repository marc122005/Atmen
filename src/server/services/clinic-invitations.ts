import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { TRPCError } from "@trpc/server";

import { env } from "~/env";
import { INVITATION_DAYS, MAX_PAGE_SIZE } from "~/lib/constants";
import { ROUTES } from "~/lib/routes";
import { daysAfter } from "~/lib/time";
import { localeSchema } from "~/schemas/locale";
import type { InvitationKey, StaffAccount } from "~/schemas/clinic-member";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { sendEmail } from "~/server/lib/email";
import { ROLE_IN_CLINIC } from "~/server/lib/permissions";
import { forgetSlots } from "~/server/services/availability";
import { forgetDirectory } from "~/server/services/doctor-directory";
import { notify } from "~/server/services/notifications";
import { Prisma } from "../../../generated/prisma/client";

/**
 * Answering an invitation to a clinic, with the link in the email or, for a doctor, from their own account.
 * Nobody is in a clinic before they said yes. Sending an invitation is in clinic-members.ts.
 */

const TOKEN_BYTES = 32;

type Names = { nameAr: string; nameEn: string };

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

const hasAccount = () =>
  new TRPCError({ code: "CONFLICT", message: "HAS_ACCOUNT" });

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function createInvitation() {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: daysAfter(new Date(), INVITATION_DAYS),
  };
}

/** In the language of who sends it: the other person may not have an account yet. */
export async function sendInvitation(
  senderId: string,
  email: string,
  token: string,
) {
  const sender = await db.user.findUniqueOrThrow({
    where: { id: senderId },
    select: { locale: true },
  });
  await sendEmail({
    to: email,
    locale: localeSchema.parse(sender.locale),
    template: "clinicInvitation",
    link: new URL(`${ROUTES.invitation}/${token}`, env.BETTER_AUTH_URL).href,
  });
}

/** Still waits for an answer, and can get one. */
const isOpen = () =>
  ({
    status: "PENDING",
    expiresAt: { gt: new Date() },
    clinic: { verificationStatus: "APPROVED" },
  }) satisfies Prisma.ClinicInvitationWhereInput;

/** The one that someone holds the link of, or chose in their account. */
const isThis = (key: InvitationKey) =>
  "token" in key
    ? { tokenHash: hashToken(key.token) }
    : { id: key.invitationId };

/** Also in the app of a doctor who has an account. Staff have nowhere to answer but the link. */
export async function notifyInvited(
  tx: Transaction,
  { email, clinic }: { email: string; clinic: Names },
) {
  const doctor = await tx.user.findFirst({
    where: { email, role: "DOCTOR", status: { in: ["PENDING", "APPROVED"] } },
    select: { id: true, locale: true },
  });
  if (doctor)
    await notify(tx, {
      userId: doctor.id,
      event: "invitation.received",
      values: {
        clinic: doctor.locale === "ar" ? clinic.nameAr : clinic.nameEn,
      },
    });
}

const isSameEmail = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

const findUser = (email: string) =>
  db.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });

/** For the page the link opens. Null when the link is wrong, used or too old. */
export async function findInvitation(token: string) {
  const invitation = await db.clinicInvitation.findFirst({
    where: { ...isOpen(), ...isThis({ token }) },
    select: {
      email: true,
      memberRole: true,
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });
  if (!invitation) return null;
  return {
    ...invitation,
    // Only who can read that inbox finds this out.
    hasAccount: (await findUser(invitation.email)) !== null,
  };
}

/** What someone with an account sees on the page. */
export const getInvitationProblem = (
  invitation: { email: string; memberRole: keyof typeof ROLE_IN_CLINIC },
  user: { email: string; role: string },
) => {
  if (!isSameEmail(user.email, invitation.email)) return "OTHER_EMAIL";
  return user.role === ROLE_IN_CLINIC[invitation.memberRole]
    ? null
    : "OTHER_ROLE";
};

/** Uses the invitation up, so it gets one answer even when two come at the same moment. */
async function useInvitation(
  tx: Transaction,
  key: InvitationKey,
  accept: boolean,
) {
  const invitation = await tx.clinicInvitation.findFirst({
    where: { ...isOpen(), ...isThis(key) },
    select: {
      id: true,
      clinicId: true,
      email: true,
      memberRole: true,
      invitedById: true,
    },
  });
  if (!invitation) throw notFound();
  const now = new Date();
  const { count } = await tx.clinicInvitation.updateMany({
    where: { id: invitation.id, status: "PENDING" },
    data: accept
      ? { status: "ACCEPTED", acceptedAt: now }
      : { status: "REJECTED", rejectedAt: now },
  });
  if (!count) throw notFound();
  return invitation;
}

type Invitation = Awaited<ReturnType<typeof useInvitation>>;

/** Must be the last thing in the transaction (see writeAudit). */
async function addMember(
  tx: Transaction,
  actor: Actor & { actorUserId: string },
  { clinicId, memberRole }: Invitation,
) {
  const key = {
    clinicId_userId: { clinicId, userId: actor.actorUserId },
  };
  const current = await tx.clinicMember.findUnique({
    where: key,
    select: { status: true },
  });
  // Already in: an owner must not become staff.
  if (current?.status === "ACTIVE") return;
  const member = {
    memberRole,
    status: "ACTIVE",
    joinedAt: new Date(),
  } as const;
  const { id } = await tx.clinicMember.upsert({
    where: key,
    create: { clinicId, userId: actor.actorUserId, ...member },
    // Someone who worked here before.
    update: member,
    select: { id: true },
  });
  await writeAudit(
    {
      ...actor,
      action: "ROLE_CHANGED",
      resourceType: "clinic_member",
      resourceId: id,
      metadata: { newRole: ROLE_IN_CLINIC[memberRole] },
    },
    tx,
  );
}

/** The clinics that wait for this doctor's answer. Found by email, so also from before they signed up. */
export async function listOwnInvitations({ actorUserId }: Actor) {
  if (!actorUserId) throw notFound();
  const { email } = await db.user.findUniqueOrThrow({
    where: { id: actorUserId },
    select: { email: true },
  });
  return db.clinicInvitation.findMany({
    where: { ...isOpen(), email, memberRole: "DOCTOR" },
    orderBy: { id: "desc" },
    take: MAX_PAGE_SIZE,
    select: {
      id: true,
      expiresAt: true,
      clinic: { select: { nameAr: true, nameEn: true } },
    },
  });
}

/**
 * Yes or no, from someone who already has the right kind of account, with the email that was invited. Only
 * yes makes them a member. Whoever sent the invitation is told.
 */
export async function answerInvitation(
  actor: Actor,
  key: InvitationKey,
  accept: boolean,
) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: actorUserId },
      select: { email: true, role: true, name: true },
    });
    const invitation = await useInvitation(tx, key, accept);
    if (getInvitationProblem(invitation, user)) throw notFound();
    const who = invitation.memberRole === "DOCTOR" ? "doctor" : "staff";
    await notify(tx, {
      userId: invitation.invitedById,
      event: `invitation.${who}${accept ? "Accepted" : "Rejected"}`,
      values: { name: user.name },
    });
    if (accept) await addMember(tx, { ...actor, actorUserId }, invitation);
  });
  if (!accept) return;
  const doctor = await db.doctor.findUnique({
    where: { userId: actorUserId },
    select: { id: true },
  });
  // A doctor who comes back can be booked here again.
  if (doctor) await Promise.all([forgetSlots(doctor.id), forgetDirectory()]);
}

/**
 * The only way to get a staff account (AUTH-02). The link came by email, so the address is confirmed.
 */
export async function createStaffAccount(
  { token, name, password, locale }: StaffAccount,
  from: Pick<Actor, "ip" | "userAgent">,
) {
  // Before the slow hash, so a wrong link costs nothing.
  const open = await db.clinicInvitation.findFirst({
    where: { ...isOpen(), ...isThis({ token }), memberRole: "STAFF" },
    select: { email: true },
  });
  if (!open) throw notFound();
  if (await findUser(open.email)) throw hasAccount();
  const context = await auth.$context;
  const hash = await context.password.hash(password);

  await db.$transaction(async (tx) => {
    const invitation = await useInvitation(tx, { token }, true);
    const { id } = await tx.user
      .create({
        data: {
          name,
          // How Better Auth saves and looks for it.
          email: invitation.email.toLowerCase(),
          emailVerified: true,
          role: "CLINIC_STAFF",
          status: "APPROVED",
          locale,
        },
        select: { id: true },
      })
      .catch((error: unknown) => {
        // Someone used the email since the check above.
        const isTaken =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002";
        throw isTaken ? hasAccount() : error;
      });
    await tx.account.create({
      data: {
        userId: id,
        accountId: id,
        providerId: "credential",
        password: hash,
      },
      select: { id: true },
    });
    await addMember(
      tx,
      { ...from, actorUserId: id, actorRole: "CLINIC_STAFF" },
      invitation,
    );
  });
}
