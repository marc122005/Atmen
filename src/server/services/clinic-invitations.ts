import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { TRPCError } from "@trpc/server";

import { env } from "~/env";
import { INVITATION_DAYS } from "~/lib/constants";
import { ROUTES } from "~/lib/routes";
import { daysAfter } from "~/lib/time";
import { localeSchema } from "~/schemas/locale";
import type { StaffAccount } from "~/schemas/clinic-member";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { sendEmail } from "~/server/lib/email";
import { ROLE_IN_CLINIC } from "~/server/lib/permissions";
import { forgetSlots } from "~/server/services/availability";
import { forgetDirectory } from "~/server/services/doctor-directory";
import { Prisma } from "../../../generated/prisma/client";

/** Joining a clinic with the link from an invitation. Sending one is in clinic-members.ts. */

const TOKEN_BYTES = 32;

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

const isOpen = (token: string) => ({
  tokenHash: hashToken(token),
  acceptedAt: null,
  expiresAt: { gt: new Date() },
  clinic: { verificationStatus: "APPROVED" as const },
});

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
    where: isOpen(token),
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

/** Uses the invitation up, so a link works once even when it is opened twice at the same moment. */
async function useInvitation(tx: Transaction, token: string) {
  const invitation = await tx.clinicInvitation.findFirst({
    where: isOpen(token),
    select: { id: true, clinicId: true, email: true, memberRole: true },
  });
  if (!invitation) throw notFound();
  const { count } = await tx.clinicInvitation.updateMany({
    where: { id: invitation.id, acceptedAt: null },
    data: { acceptedAt: new Date() },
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

/** For someone who already has the right kind of account, with the email that was invited. */
export async function acceptInvitation(actor: Actor, token: string) {
  const { actorUserId } = actor;
  if (!actorUserId) throw notFound();
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: actorUserId },
      select: { email: true, role: true },
    });
    const invitation = await useInvitation(tx, token);
    if (getInvitationProblem(invitation, user)) throw notFound();
    await addMember(tx, { ...actor, actorUserId }, invitation);
  });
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
    where: { ...isOpen(token), memberRole: "STAFF" },
    select: { email: true },
  });
  if (!open) throw notFound();
  if (await findUser(open.email)) throw hasAccount();
  const context = await auth.$context;
  const hash = await context.password.hash(password);

  await db.$transaction(async (tx) => {
    const invitation = await useInvitation(tx, token);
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
