import "server-only";

import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { isActiveConsent } from "~/server/services/consent";
import { getOwnDoctorId } from "~/server/services/doctor-profile";

const SOON_DAYS = 7;

/** How many patients share records with the doctor, and how many of those end within a week. */
export async function countSharing(actor: Actor) {
  const where = {
    granteeDoctorId: await getOwnDoctorId(actor),
    ...isActiveConsent(),
  };
  const soon = daysAfter(new Date(), SOON_DAYS);
  const [total, expiringSoon] = await Promise.all([
    db.consent.count({ where }),
    db.consent.count({
      where: { AND: [where, { expiresAt: { lte: soon } }] },
    }),
  ]);
  return { total, expiringSoon };
}
