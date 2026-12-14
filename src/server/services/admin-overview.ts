import "server-only";

import {
  fromCairoLocal,
  startOfCairoDay,
  daysAfter,
  toCairo,
} from "~/lib/time";
import { db } from "~/server/db";
import { CURRENT_KEY } from "~/server/lib/encryption";
import { countBlockedAttempts } from "~/server/lib/ratelimit";
import { isDatabaseHealthy } from "~/server/services/health";
import { getErrorCount, getUptime } from "~/server/services/monitoring";
import type { UserRole } from "../../../generated/prisma/enums";

const WEEK_DAYS = 7;
/** Who can see other people's data, so two-step sign-in matters most for them (AUTH-04). */
const STAFF_ROLES = [
  "DOCTOR",
  "CLINIC_OWNER",
  "CLINIC_STAFF",
  "ADMIN",
] as const satisfies UserRole[];

/** The numbers of the platform right now. Nothing here is about one person. */
export async function getOverview() {
  const now = new Date();
  const monthStart = fromCairoLocal(
    `${toCairo(now).date.slice(0, 8)}01`,
    "00:00",
  );
  const [roles, newPatients, waiting, clinics, sessions, incidents] =
    await Promise.all([
      db.user.groupBy({ by: ["role"], _count: true }),
      db.user.count({
        where: { role: "PATIENT", createdAt: { gte: monthStart } },
      }),
      db.verificationRequest.groupBy({
        by: ["subjectType"],
        where: { status: "PENDING" },
        _count: true,
      }),
      db.clinic.count(),
      db.session.count({ where: { expiresAt: { gt: now } } }),
      db.breakGlassAccess.count({ where: { reviewStatus: "PENDING_REVIEW" } }),
    ]);
  const countRole = (role: UserRole) =>
    roles.find((one) => one.role === role)?._count ?? 0;
  const countWaiting = (type: "DOCTOR" | "CLINIC") =>
    waiting.find(({ subjectType }) => subjectType === type)?._count ?? 0;
  return {
    patients: countRole("PATIENT"),
    newPatients,
    doctors: countRole("DOCTOR"),
    waitingDoctors: countWaiting("DOCTOR"),
    clinics,
    waitingClinics: countWaiting("CLINIC"),
    clinicTeam: countRole("CLINIC_OWNER") + countRole("CLINIC_STAFF"),
    admins: countRole("ADMIN"),
    sessions,
    incidents,
  };
}

/** Apart from the numbers, because other companies can take a while to answer. */
export async function getHealth() {
  const [isDatabaseUp, uptime, errors] = await Promise.all([
    isDatabaseHealthy(),
    getUptime(),
    getErrorCount(),
  ]);
  return { isDatabaseUp, uptime, errors };
}

export async function getSecurity() {
  const now = new Date();
  // Today and the six days before it, like the counter of refused attempts.
  const since = startOfCairoDay(daysAfter(now, 1 - WEEK_DAYS));
  const [users, failedSignIns, blockedAttempts, admins] = await Promise.all([
    db.user.groupBy({
      by: ["role", "twoFactorEnabled"],
      where: { role: { in: [...STAFF_ROLES] } },
      _count: true,
    }),
    db.auditLog.count({
      where: { action: "LOGIN_FAILED", createdAt: { gte: since } },
    }),
    countBlockedAttempts(WEEK_DAYS),
    db.session.findMany({
      where: { expiresAt: { gt: now }, user: { role: "ADMIN" } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        userId: true,
        userAgent: true,
        ipAddress: true,
        updatedAt: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  const count = (role: UserRole, isOn?: boolean) =>
    users
      .filter(
        (one) =>
          one.role === role &&
          (isOn === undefined || one.twoFactorEnabled === isOn),
      )
      .reduce((sum, { _count }) => sum + _count, 0);
  return {
    keyVersion: CURRENT_KEY,
    failedSignIns,
    blockedAttempts,
    twoStep: STAFF_ROLES.map((role) => ({
      role,
      on: count(role, true),
      all: count(role),
    })),
    adminSessions: admins.map(({ user, userId, ...session }) => ({
      ...session,
      accountId: userId,
      name: user.name,
    })),
  };
}
