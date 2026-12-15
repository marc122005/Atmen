import "server-only";

import type { Transaction } from "~/server/lib/audit";
import type { ClinicContext } from "~/server/services/clinic-settings";
import type { Prisma } from "../../../generated/prisma/client";

/**
 * Who answers when a patient asks for a visit. In their own practice, and in a clinic they own
 * (docs/decisions.md #2), that is the doctor. In any other clinic it is the clinic, and the doctor only
 * sees the visit once it is confirmed.
 *
 * Nothing about this is saved with the visit, so the functions here are the only place with the rule.
 */
export type Answerer = "DOCTOR" | "CLINIC";

const OWNER = {
  memberRole: "OWNER",
  status: "ACTIVE",
} as const satisfies Prisma.ClinicMemberWhereInput;

const ownedBy = (doctorId: string) =>
  ({
    ...OWNER,
    user: { doctor: { id: doctorId } },
  }) satisfies Prisma.ClinicMemberWhereInput;

export async function whoAnswers(
  tx: Pick<Transaction, "clinicMember">,
  { doctorId, clinicId }: { doctorId: string; clinicId: string | null },
): Promise<Answerer> {
  if (!clinicId) return "DOCTOR";
  const owner = await tx.clinicMember.findFirst({
    where: { clinicId, ...ownedBy(doctorId) },
    select: { id: true },
  });
  return owner ? "DOCTOR" : "CLINIC";
}

/** The visits of a doctor that they answer themselves. */
export const answeredByDoctor = (doctorId: string) =>
  ({
    OR: [
      { clinicId: null },
      { clinic: { members: { some: ownedBy(doctorId) } } },
    ],
  }) satisfies Prisma.AppointmentWhereInput;

/** The doctors who answer for themselves in this clinic. It answers for all the others. */
export async function listOwnerDoctors({
  clinicDb,
}: Pick<ClinicContext, "clinicDb">) {
  const owners = await clinicDb.clinicMember.findMany({
    where: { ...OWNER, user: { doctor: { isNot: null } } },
    select: { user: { select: { doctor: { select: { id: true } } } } },
  });
  return owners.map(({ user }) => user.doctor!.id);
}
