import "server-only";

import type { DirectoryFilters, DoctorSearch } from "~/schemas/directory";
import { db } from "~/server/db";
import { cached, forget } from "~/server/lib/cache";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { forgetSlots } from "~/server/services/availability";
import type { Prisma } from "../../../generated/prisma/client";

const TOPIC = "directory";
/** Also how long it can take to notice a change when Redis was down. */
const CACHE_SECONDS = 5 * 60;

/** For everything that changes what patients see: a profile, fees, places, reviews or an approval. */
export const forgetDirectory = () => forget(TOPIC);

/** After an admin opens or closes doctors, or a clinic they work in: also the times they can be booked. */
export async function forgetDoctors(where: Prisma.DoctorWhereInput) {
  const doctors = await db.doctor.findMany({ where, select: { id: true } });
  if (!doctors.length) return;
  await Promise.all([
    forgetDirectory(),
    ...doctors.map(({ id }) => forgetSlots(id)),
  ]);
}

/** Everyone who works in a clinic. */
export const forgetClinicDoctors = (clinicId: string) =>
  forgetDoctors({ user: { clinicMemberships: { some: { clinicId } } } });

/** Doctors and their accounts have to be approved before anyone finds them (UI-15). */
const IS_PUBLIC = {
  verificationStatus: "APPROVED",
  user: { status: "APPROVED" },
} as const satisfies Prisma.DoctorWhereInput;

/** Only clinics with an approved license. */
const PUBLIC_PLACE = {
  isActive: true,
  visitType: "IN_CLINIC",
  clinic: { verificationStatus: "APPROVED" },
} as const satisfies Prisma.AvailabilityRuleWhereInput;

const NAMES = { nameAr: true, nameEn: true } as const;

const CARD = {
  id: true,
  title: true,
  feeInClinicPiasters: true,
  feeTelehealthPiasters: true,
  ratingAvg: true,
  ratingCount: true,
  user: { select: { name: true } },
  specialties: {
    orderBy: [{ isPrimary: "desc" }, { specialtyId: "asc" }],
    select: { specialty: { select: NAMES } },
  },
  availabilityRules: {
    where: PUBLIC_PLACE,
    distinct: ["branchId"],
    orderBy: { branchId: "asc" },
    select: {
      branch: {
        select: {
          id: true,
          addressLine: true,
          area: { select: NAMES },
          clinic: { select: NAMES },
        },
      },
    },
  },
} as const satisfies Prisma.DoctorSelect;

function toCard({
  user,
  specialties,
  availabilityRules,
  ratingAvg,
  ...doctor
}: Prisma.DoctorGetPayload<{ select: typeof CARD }>) {
  return {
    ...doctor,
    name: user.name,
    ratingAvg: Number(ratingAvg),
    /** The main one first. */
    specialties: specialties.map(({ specialty }) => specialty),
    /** Where they see patients. */
    places: availabilityRules.flatMap(({ branch }) => branch ?? []),
  };
}

function getWhere({
  name,
  specialtyId,
  areaId,
  isVideo,
  minFee,
  maxFee,
}: DirectoryFilters): Prisma.DoctorWhereInput {
  const fee =
    minFee === null && maxFee === null
      ? // No fee means no video visits.
        isVideo
        ? { not: null }
        : undefined
      : { gte: minFee ?? undefined, lte: maxFee ?? undefined };
  return {
    ...IS_PUBLIC,
    ...(name && {
      user: {
        ...IS_PUBLIC.user,
        name: { contains: name, mode: "insensitive" },
      },
    }),
    ...(specialtyId && { specialties: { some: { specialtyId } } }),
    ...(areaId && {
      availabilityRules: { some: { ...PUBLIC_PLACE, branch: { areaId } } },
    }),
    ...(fee && {
      [isVideo ? "feeTelehealthPiasters" : "feeInClinicPiasters"]: fee,
    }),
  };
}

/** Doctors anyone can find, the best rated first. */
export async function searchDoctors({ filters, ...page }: DoctorSearch) {
  const load = async () =>
    toPage(
      (
        await db.doctor.findMany({
          where: getWhere(filters),
          orderBy: [
            { ratingAvg: "desc" },
            { ratingCount: "desc" },
            { id: "asc" },
          ],
          ...pageArgs(page),
          select: CARD,
        })
      ).map(toCard),
      page,
    );
  // There are too many names to remember them all, and few people type the same one.
  if (filters.name) return load();
  return cached(
    {
      topic: TOPIC,
      input: { filters, limit: page.limit, cursor: page.cursor ?? null },
      seconds: CACHE_SECONDS,
    },
    load,
  );
}

/** The public page of a doctor. Null when there is none, or they aren't approved. */
export const getPublicDoctor = (doctorId: string) =>
  cached(
    { topic: TOPIC, input: { doctorId }, seconds: CACHE_SECONDS },
    async () => {
      const doctor = await db.doctor.findFirst({
        where: { id: doctorId, ...IS_PUBLIC },
        select: { ...CARD, bioAr: true, bioEn: true, yearsExperience: true },
      });
      return (
        doctor && {
          ...toCard(doctor),
          bioAr: doctor.bioAr,
          bioEn: doctor.bioEn,
          yearsExperience: doctor.yearsExperience,
        }
      );
    },
  );
