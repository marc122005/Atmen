import "server-only";

import { TRPCError } from "@trpc/server";

import { BLOCKED_STATUSES, isBlocked } from "~/lib/account-status";
import { ROUTES } from "~/lib/routes";
import { phoneSchema } from "~/schemas/patient";
import type { NewAdmin, RoleChange, UsersInput } from "~/schemas/admin-user";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { blindIndex } from "~/server/lib/encryption";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { changeUserRole, suspendUser } from "~/server/services/account";
import { forgetDoctors } from "~/server/services/doctor-directory";
import { Prisma } from "../../../generated/prisma/client";
import type { AccountStatus, UserRole } from "../../../generated/prisma/enums";

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const ROLES_IN = {
  ALL: undefined,
  PATIENTS: { in: ["PATIENT"] },
  DOCTORS: { in: ["DOCTOR"] },
  CLINICS: { in: ["CLINIC_OWNER", "CLINIC_STAFF"] },
  ADMINS: { in: ["ADMIN"] },
} as const satisfies Record<
  UsersInput["group"],
  { in: readonly UserRole[] } | undefined
>;

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
const badRequest = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

export const countUsers = () => db.user.count();

function matches(search: string): Prisma.UserWhereInput {
  if (UUID.test(search)) return { id: search };
  if (search.includes("@")) return { email: search.toLowerCase() };
  const { data: phone } = phoneSchema.safeParse(search);
  if (phone) return { phoneHash: blindIndex(phone, "digits") };
  return { name: { contains: search, mode: "insensitive" } };
}

/** The newest first. */
export async function listUsers({
  group,
  status,
  search,
  ...page
}: UsersInput) {
  const role = ROLES_IN[group];
  const rows = await db.user.findMany({
    ...pageArgs(page),
    where: {
      role: role && { in: [...role.in] },
      status,
      ...(search && matches(search)),
    },
    orderBy: { id: "desc" },
    select: {
      id: true,
      name: true,
      role: true,
      status: true,
      lastLoginAt: true,
    },
  });
  return toPage(rows, page);
}

/** What someone's account can become without making up anything about them. */
const account = {
  id: true,
  role: true,
  status: true,
  patient: { select: { id: true } },
  doctor: { select: { verificationStatus: true } },
  clinicsOwned: { select: { verificationStatus: true } },
  clinicMemberships: {
    where: { status: "ACTIVE", memberRole: "STAFF" },
    select: { id: true },
  },
} as const satisfies Prisma.UserSelect;
type Account = Prisma.UserGetPayload<{ select: typeof account }>;

function getPossibleRoles({
  role,
  patient,
  doctor,
  clinicsOwned,
  clinicMemberships,
}: Account) {
  // Admins are new accounts, so a patient or doctor never loses their own file or work to it.
  if (role === "ADMIN") return [];
  const roles: UserRole[] = [];
  if (patient) roles.push("PATIENT");
  if (doctor) roles.push("DOCTOR");
  if (clinicsOwned.length) roles.push("CLINIC_OWNER");
  if (clinicMemberships.length) roles.push("CLINIC_STAFF");
  return roles.filter((one) => one !== role);
}

/** What a role is allowed right now: doctors and clinics depend on their license (AUTH-03). */
function getStatus(
  role: UserRole,
  { doctor, clinicsOwned }: Account,
): AccountStatus {
  const licenses =
    role === "DOCTOR"
      ? [doctor?.verificationStatus]
      : role === "CLINIC_OWNER"
        ? clinicsOwned.map(({ verificationStatus }) => verificationStatus)
        : (["APPROVED"] as const);
  if (licenses.some((status) => status === "APPROVED")) return "APPROVED";
  return licenses.some((status) => status === "PENDING")
    ? "PENDING"
    : "REJECTED";
}

async function findAccount(accountId: string) {
  const found = await db.user.findUnique({
    where: { id: accountId },
    select: account,
  });
  if (!found) throw notFound();
  return found;
}

/** About the account only: nothing medical, not even that there is a file. */
export async function getUserSummary(actor: Actor, accountId: string) {
  const [found, user] = await Promise.all([
    findAccount(accountId),
    db.user.findUnique({
      where: { id: accountId },
      select: {
        name: true,
        email: true,
        emailVerified: true,
        twoFactorEnabled: true,
        createdAt: true,
        lastLoginAt: true,
        patient: { select: { lockedAt: true } },
        _count: {
          select: { sessions: { where: { expiresAt: { gt: new Date() } } } },
        },
      },
    }),
  ]);
  if (!user) throw notFound();
  const { _count, patient, ...details } = user;
  return {
    ...details,
    id: found.id,
    role: found.role,
    status: found.status,
    /** When they closed the account themself. Null when an admin suspended it. */
    closedAt: patient?.lockedAt ?? null,
    sessionCount: _count.sessions,
    possibleRoles: getPossibleRoles(found),
    isYou: accountId === actor.actorUserId,
  };
}

/** So there is always an admin left, and nobody locks themself out by accident. */
function assertOther(actor: Actor, accountId: string) {
  if (accountId === actor.actorUserId) throw badRequest("YOUR_OWN_ACCOUNT");
}

export async function suspendAccount(actor: Actor, accountId: string) {
  assertOther(actor, accountId);
  const { status } = await findAccount(accountId);
  if (isBlocked(status)) return;
  await suspendUser(accountId, actor);
  await forgetDoctors({ userId: accountId });
}

/**
 * Opens a suspended account again, as far as its license allows. Also one that its patient closed: their
 * file is unlocked, but nobody gets back the access they had.
 */
export async function reactivateAccount(actor: Actor, accountId: string) {
  assertOther(actor, accountId);
  const found = await findAccount(accountId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: accountId, status: { in: [...BLOCKED_STATUSES] } },
      data: { status: getStatus(found.role, found) },
    });
    if (!count) return;
    await tx.patient.updateMany({
      where: { userId: accountId },
      data: { lockedAt: null },
    });
    await writeAudit(
      {
        ...actor,
        action: "ACCOUNT_REACTIVATED",
        resourceType: "user",
        resourceId: accountId,
      },
      tx,
    );
  });
  await forgetDoctors({ userId: accountId });
}

export async function changeRole(
  actor: Actor,
  { accountId, newRole }: RoleChange,
) {
  assertOther(actor, accountId);
  const found = await findAccount(accountId);
  if (!getPossibleRoles(found).includes(newRole))
    throw badRequest("ROLE_NOT_POSSIBLE");
  await changeUserRole(
    accountId,
    newRole,
    actor,
    // Suspended stays suspended, and closed stays closed.
    isBlocked(found.status) ? undefined : getStatus(newRole, found),
  );
  await forgetDoctors({ userId: accountId });
}

/** Signs someone out on every device (AUTH-10). Also allowed for your own account. */
export async function endSessions(actor: Actor, accountId: string) {
  await findAccount(accountId);
  await db.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: accountId } });
    await writeAudit(
      {
        ...actor,
        action: "SESSIONS_REVOKED",
        resourceType: "user",
        resourceId: accountId,
      },
      tx,
    );
  });
}

/**
 * Another admin (AUTH-02). They choose a password with the link in the email, which also proves that the
 * address is theirs.
 */
export async function createAdmin(actor: Actor, { name, email }: NewAdmin) {
  const address = email.toLowerCase();
  try {
    await db.$transaction(async (tx) => {
      const { id } = await tx.user.create({
        data: {
          name,
          email: address,
          emailVerified: true,
          role: "ADMIN",
          status: "APPROVED",
        },
        select: { id: true },
      });
      await writeAudit(
        {
          ...actor,
          action: "ADMIN_CREATED",
          resourceType: "user",
          resourceId: id,
        },
        tx,
      );
    });
  } catch (error) {
    const isTaken =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    throw isTaken ? badRequest("EMAIL_TAKEN") : error;
  }
  await auth.api.requestPasswordReset({
    body: { email: address, redirectTo: ROUTES.resetPassword },
  });
}
