import "server-only";

import { TRPCError } from "@trpc/server";

import type { ClinicsInput, ClinicSuspension } from "~/schemas/admin-clinic";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import {
  applyDecision,
  sendDecision,
} from "~/server/services/admin-verifications";
import { forgetClinicDoctors } from "~/server/services/doctor-directory";

export const countClinics = () => db.clinic.count();

/** The newest first. */
export async function listClinics({ status, search, ...page }: ClinicsInput) {
  const contains = { contains: search, mode: "insensitive" } as const;
  const rows = await db.clinic.findMany({
    ...pageArgs(page),
    where: {
      verificationStatus: status,
      OR: search
        ? [
            { nameAr: contains },
            { nameEn: contains },
            { licenseNumber: contains },
          ]
        : undefined,
    },
    orderBy: { id: "desc" },
    select: {
      id: true,
      nameAr: true,
      nameEn: true,
      licenseNumber: true,
      verificationStatus: true,
      createdAt: true,
      owner: { select: { name: true, email: true } },
      branches: {
        where: { isMain: true },
        select: { area: { select: { nameAr: true, nameEn: true } } },
      },
      members: {
        where: { status: "ACTIVE" },
        select: { memberRole: true },
      },
      _count: { select: { branches: true } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(({ branches, members, _count, ...clinic }) => ({
      ...clinic,
      area: branches[0]?.area ?? null,
      branchCount: _count.branches,
      doctorCount: members.filter(({ memberRole }) => memberRole === "DOCTOR")
        .length,
      staffCount: members.filter(({ memberRole }) => memberRole === "STAFF")
        .length,
    })),
    nextCursor,
  };
}

/**
 * Closes a clinic: its license stops counting, which every portal, the booking pages and the directory look
 * at on each request. Visits that are already booked stay.
 */
export const suspendClinic = (
  actor: Actor,
  { listedId, reason }: ClinicSuspension,
) => changeClinic(actor, listedId, "REVOKED", reason);

export const reopenClinic = (actor: Actor, listedId: string) =>
  changeClinic(actor, listedId, "APPROVED", null);

async function changeClinic(
  actor: Actor,
  clinicId: string,
  decision: "APPROVED" | "REVOKED",
  reason: string | null,
) {
  const from = decision === "APPROVED" ? "REVOKED" : "APPROVED";
  const user = await db.$transaction(async (tx) => {
    const { count } = await tx.clinic.updateMany({
      where: { id: clinicId, verificationStatus: from },
      data: { verificationStatus: decision },
    });
    // It doesn't exist, or another admin was faster.
    if (!count)
      throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
    // So the page with the licenses says the same.
    await tx.verificationRequest.updateMany({
      where: { clinicId, status: from },
      data: {
        status: decision,
        reviewedById: actor.actorUserId,
        reviewedAt: new Date(),
        reviewNotes: reason,
      },
    });
    return applyDecision(tx, actor, { doctorId: null, clinicId }, decision);
  });
  await forgetClinicDoctors(clinicId);
  await sendDecision(user, decision);
}
