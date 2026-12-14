import "server-only";

import { TRPCError } from "@trpc/server";

import { db } from "~/server/db";

/** The clinics someone works in now, and their branches. The main branch comes first. */
const listClinics = (userId: string) =>
  db.clinicMember.findMany({
    where: {
      userId,
      status: "ACTIVE",
      clinic: { verificationStatus: "APPROVED" },
    },
    orderBy: { id: "asc" },
    select: {
      clinicId: true,
      memberRole: true,
      defaultBranchId: true,
      clinic: {
        select: {
          nameAr: true,
          nameEn: true,
          branches: {
            orderBy: [{ isMain: "desc" }, { id: "asc" }],
            select: { id: true, name: true },
          },
        },
      },
    },
  });

type Session = { id: string; userId: string; activeClinicId?: string | null };

/**
 * The clinic and branch that someone is looking at, and everything they can switch to. Null without an
 * approved clinic. The first time, or when they left the clinic they had chosen, it chooses one.
 */
export async function getActiveClinic(
  { id, userId, activeClinicId = null }: Session,
  chosenBranchId?: string,
) {
  const clinics = await listClinics(userId);
  const active =
    clinics.find(({ clinicId }) => clinicId === activeClinicId) ?? clinics[0];
  if (!active) return null;
  const { clinicId, memberRole, defaultBranchId, clinic } = active;
  if (clinicId !== activeClinicId)
    await db.session.updateMany({
      // Not if they chose another one in the meantime.
      where: { id, activeClinicId },
      data: { activeClinicId: clinicId },
    });
  const hasBranch = (branchId?: string | null) =>
    clinic.branches.some(({ id }) => id === branchId);
  return {
    clinicId,
    memberRole,
    nameAr: clinic.nameAr,
    nameEn: clinic.nameEn,
    branchId:
      [chosenBranchId, defaultBranchId].find(hasBranch) ??
      clinic.branches[0]?.id ??
      null,
    choices: clinics.map(({ clinicId, clinic }) => ({ clinicId, ...clinic })),
  };
}

/** Switches this session to a branch, and to the clinic it belongs to (AUTHZ-05). */
export async function chooseBranch({ id, userId }: Session, branchId: string) {
  const clinics = await listClinics(userId);
  const chosen = clinics.find(({ clinic }) =>
    clinic.branches.some((branch) => branch.id === branchId),
  );
  if (!chosen) throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
  await db.session.updateMany({
    where: { id, userId },
    data: { activeClinicId: chosen.clinicId },
  });
}
