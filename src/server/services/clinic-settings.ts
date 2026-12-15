import "server-only";

import { TRPCError } from "@trpc/server";

import {
  type BranchUpdate,
  type ClinicContact,
  type OpenDays,
  openDaysSchema,
  type RoomUpdate,
  type ServiceUpdate,
} from "~/schemas/clinic";
import { type Actor, writeAudit } from "~/server/lib/audit";
import type { createClinicDb } from "~/server/lib/clinic-db";
import { forgetDirectory } from "~/server/services/doctor-directory";
import {
  claimClinicLogo,
  deleteClinicLogo,
  getViewUrl,
} from "~/server/services/file";
import { Prisma } from "../../../generated/prisma/client";

/** What clinicProcedure gives. `clinicDb` only sees this clinic, so no id here can reach another one. */
export type ClinicContext = {
  actor: Actor;
  clinicId: string;
  clinicDb: ReturnType<typeof createClinicDb>;
};

export async function getClinicSettings({
  actor,
  clinicId,
  clinicDb,
}: ClinicContext) {
  const { logoFileId, branches, ...clinic } =
    await clinicDb.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: {
        nameAr: true,
        nameEn: true,
        licenseNumber: true,
        phone: true,
        email: true,
        logoFileId: true,
        autoConfirmBookings: true,
        branches: {
          orderBy: [{ isMain: "desc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            isMain: true,
            areaId: true,
            area: { select: { nameAr: true, nameEn: true } },
            addressLine: true,
            phone: true,
            workingHours: true,
            rooms: {
              orderBy: { name: "asc" },
              select: { id: true, name: true, isActive: true },
            },
          },
        },
        services: {
          orderBy: [{ isActive: "desc" }, { id: "asc" }],
          select: {
            id: true,
            nameAr: true,
            nameEn: true,
            pricePiasters: true,
            durationMinutes: true,
            visitType: true,
            isActive: true,
          },
        },
      },
    });
  return {
    ...clinic,
    logoUrl: logoFileId && (await getViewUrl(actor, logoFileId)).url,
    branches: branches.map(({ workingHours, ...branch }) => ({
      ...branch,
      openDays: readOpenDays(workingHours),
    })),
  };
}

/** A branch starts with `{}`, before anyone has set its hours. */
export const readOpenDays = (workingHours: unknown): OpenDays =>
  openDaysSchema.safeParse(workingHours).data ?? [];

export async function updateClinicContact(
  { actor, clinicId, clinicDb }: ClinicContext,
  { phone, email, logoFileId }: ClinicContact,
) {
  const where = { id: clinicId };
  if (logoFileId) await claimClinicLogo(actor, clinicId, logoFileId);
  const before = await clinicDb.clinic.findUniqueOrThrow({
    where,
    select: { logoFileId: true },
  });
  await clinicDb.clinic.update({
    where,
    data: {
      phone: phone || null,
      email: email || null,
      ...(logoFileId && { logoFileId }),
    },
    select: { id: true },
  });
  if (logoFileId && before.logoFileId && before.logoFileId !== logoFileId)
    await deleteClinicLogo(before.logoFileId);
}

/** For the doctors the clinic answers for. An owner who is a doctor has their own setting. */
export async function setClinicAutoConfirm(
  { actor, clinicId, clinicDb }: ClinicContext,
  isOn: boolean,
) {
  await clinicDb.$transaction(async (tx) => {
    await tx.clinic.update({
      where: { id: clinicId },
      data: { autoConfirmBookings: isOn },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "SETTINGS_CHANGED",
        resourceType: "clinic",
        resourceId: clinicId,
      },
      tx,
    );
  });
}

export async function saveBranch(
  { clinicId, clinicDb }: ClinicContext,
  { branchId, phone, ...details }: BranchUpdate,
) {
  const data = { ...details, phone: phone || null };
  const select = { id: true };
  if (branchId)
    await clinicDb.clinicBranch.update({
      where: { id: branchId },
      data,
      select,
    });
  else
    await clinicDb.clinicBranch.create({ data: { clinicId, ...data }, select });
  // Patients find doctors by the area of their branch.
  await forgetDirectory();
}

/** For display only. When patients can book depends on the hours of each doctor. */
export async function setOpeningHours(
  { clinicDb }: ClinicContext,
  branchId: string,
  days: OpenDays,
) {
  await clinicDb.clinicBranch.update({
    where: { id: branchId },
    data: { workingHours: days },
    select: { id: true },
  });
}

/** Rooms are never deleted, because visits keep the one they were in. */
export async function saveRoom(
  { clinicId, clinicDb }: ClinicContext,
  { roomId, branchId, ...data }: RoomUpdate,
) {
  const select = { id: true };
  try {
    if (roomId)
      await clinicDb.room.update({
        where: { id: roomId, branchId },
        data,
        select,
      });
    else
      await clinicDb.room.create({
        data: { clinicId, branchId, ...data },
        select,
      });
  } catch (error) {
    const isTaken =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    throw isTaken
      ? new TRPCError({ code: "CONFLICT", message: "NAME_TAKEN" })
      : error;
  }
}

/** A new price only counts from now on: an invoice keeps the one it was made with. */
export async function saveService(
  { clinicId, clinicDb }: ClinicContext,
  { serviceId, ...data }: ServiceUpdate,
) {
  const select = { id: true };
  if (serviceId)
    await clinicDb.clinicService.update({
      where: { id: serviceId },
      data,
      select,
    });
  else
    await clinicDb.clinicService.create({
      data: { clinicId, ...data },
      select,
    });
}
