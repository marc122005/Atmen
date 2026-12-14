import "server-only";

import { redirect } from "next/navigation";

import { isBlocked } from "~/lib/account-status";
import { type Portal, PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { needsTwoFactor } from "~/server/lib/permissions";
import { getSession } from "~/server/lib/session";
import type { AccountStatus, UserRole } from "../../../generated/prisma/enums";

const PORTAL_OF = {
  PATIENT: "patient",
  DOCTOR: "doctor",
  CLINIC_OWNER: "clinic",
  CLINIC_STAFF: "clinic",
  ADMIN: "admin",
} as const satisfies Record<UserRole, Portal>;

type User = {
  role: UserRole;
  status: AccountStatus;
  twoFactorEnabled?: boolean | null;
};

/** The only place someone may go to right now. */
export function getStartPath(user: User | undefined) {
  if (!user || isBlocked(user.status)) return ROUTES.signIn;
  if (needsTwoFactor(user.role) && !user.twoFactorEnabled)
    return ROUTES.twoStepSetup;
  // Waiting for an admin to check the license, or refused (AUTH-03).
  if (user.status !== "APPROVED") return ROUTES.underReview;
  return PORTALS[PORTAL_OF[user.role]].home;
}

/**
 * Lets in only people this portal is for, and sends everyone else where they belong (ARCH-03). Every
 * page calls it as well as the layout: Next.js doesn't run a layout again when moving between its pages.
 */
export async function requirePortal(portal: Portal) {
  const session = await getSession();
  const path = getStartPath(session?.user);
  if (!session || path !== PORTALS[portal].home) redirect(path);
  return session;
}
