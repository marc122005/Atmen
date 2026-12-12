import "server-only";

import type { Portal } from "~/lib/portals";
import { db } from "~/server/db";
import type { ClinicMemberRole } from "../../../generated/prisma/enums";

type Name = { nameAr: string; nameEn: string };

type Identity = {
  mrn?: string;
  specialty?: Name;
  clinic?: Name;
  memberRole?: ClinicMemberRole;
};

/** What the sidebar shows about the person using it, next to their name. */
export async function getPortalIdentity(
  portal: Portal,
  userId: string,
  activeClinicId?: string | null,
): Promise<Identity> {
  if (portal === "admin") return {};
  if (portal === "patient") {
    const patient = await db.patient.findUnique({
      where: { userId },
      select: { mrn: true },
    });
    return { mrn: patient?.mrn };
  }

  const name = { select: { nameAr: true, nameEn: true } } as const;
  const [doctor, memberships] = await Promise.all([
    portal === "doctor"
      ? db.doctorSpecialty.findFirst({
          where: { doctor: { userId }, isPrimary: true },
          select: { specialty: name },
        })
      : null,
    db.clinicMember.findMany({
      where: { userId, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { clinicId: true, memberRole: true, clinic: name },
    }),
  ]);
  const membership =
    memberships.find(({ clinicId }) => clinicId === activeClinicId) ??
    memberships[0];
  return {
    specialty: doctor?.specialty,
    clinic: membership?.clinic,
    memberRole: membership?.memberRole,
  };
}
