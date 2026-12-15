import "server-only";

import { TRPCError } from "@trpc/server";

import { MAX_PAGE_SIZE } from "~/lib/constants";
import {
  daysAfter,
  fromTimeColumn,
  startOfCairoDay,
  toCairo,
} from "~/lib/time";
import type { MemberInvitation } from "~/schemas/clinic-member";
import { db } from "~/server/db";
import { writeAudit } from "~/server/lib/audit";
import { can, ROLE_IN_CLINIC } from "~/server/lib/permissions";
import { takeAttempt } from "~/server/lib/ratelimit";
import {
  ACTIVE_VISITS,
  countDaySlots,
  forgetSlots,
} from "~/server/services/availability";
import {
  createInvitation,
  notifyInvited,
  sendInvitation,
} from "~/server/services/clinic-invitations";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { forgetDirectory } from "~/server/services/doctor-directory";
import type { UserRole } from "../../../generated/prisma/enums";

/** How long the clinic still sees what someone answered. */
const ANSWERS_SHOWN_DAYS = 30;

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** The people who work in the clinic, and how busy its doctors are today. */
export async function getTeam({
  clinicId,
  clinicDb,
  role,
}: ClinicContext & { role: UserRole }) {
  const canManage = can(role, "members:manage");
  const now = new Date();
  const [members, rooms, invitations] = await Promise.all([
    clinicDb.clinicMember.findMany({
      where: { status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        memberRole: true,
        jobTitle: true,
        defaultRoomId: true,
        defaultRoom: { select: { name: true } },
        user: {
          select: {
            name: true,
            doctor: {
              select: {
                id: true,
                verificationStatus: true,
                specialties: {
                  where: { isPrimary: true },
                  select: {
                    specialty: { select: { nameAr: true, nameEn: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    canManage
      ? clinicDb.room.findMany({
          where: { isActive: true },
          orderBy: [{ branchId: "asc" }, { name: "asc" }],
          select: { id: true, name: true, branch: { select: { name: true } } },
        })
      : [],
    // An email address is only for who sent the invitation.
    canManage ? listInvitations({ clinicDb }) : [],
  ]);

  const doctorIds = members.flatMap(({ user }) => user.doctor?.id ?? []);
  const today = startOfCairoDay(now);
  const [slotCounts, rules, visits] = await Promise.all([
    Promise.all(
      doctorIds.map((id) => countDaySlots(id, clinicId, toCairo(now).date)),
    ),
    clinicDb.availabilityRule.findMany({
      where: { doctorId: { in: doctorIds }, isActive: true },
      orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
      select: {
        doctorId: true,
        weekday: true,
        startTime: true,
        endTime: true,
      },
    }),
    clinicDb.appointment.findMany({
      where: {
        doctorId: { in: doctorIds },
        status: { in: [...ACTIVE_VISITS, "COMPLETED"] },
        deletedAt: null,
        // A day can have 23 or 25 hours.
        startsAt: { gte: today, lt: startOfCairoDay(daysAfter(today, 1.5)) },
      },
      select: { doctorId: true },
    }),
  ]);

  const doctors = [];
  const staff = [];
  for (const { user, defaultRoom, ...member } of members) {
    const { doctor, name } = user;
    const person = {
      ...member,
      name,
      room: defaultRoom?.name ?? null,
    };
    if (!doctor) {
      staff.push(person);
      continue;
    }
    const visitCount = visits.filter(
      ({ doctorId }) => doctorId === doctor.id,
    ).length;
    doctors.push({
      ...person,
      isVerified: doctor.verificationStatus === "APPROVED",
      specialty: doctor.specialties[0]?.specialty ?? null,
      hours: rules
        .filter(({ doctorId }) => doctorId === doctor.id)
        .map(({ weekday, startTime, endTime }) => ({
          weekday,
          startTime: fromTimeColumn(startTime),
          endTime: fromTimeColumn(endTime),
        })),
      visitCount,
      // More than the hours have room for, when they changed after someone booked.
      slotCount: Math.max(
        visitCount,
        slotCounts[doctorIds.indexOf(doctor.id)] ?? 0,
      ),
    });
  }
  return { canManage, doctors, staff, rooms, invitations };
}

/** Those that wait for an answer, and what was answered lately. The newest first. */
async function listInvitations({ clinicDb }: Pick<ClinicContext, "clinicDb">) {
  const now = new Date();
  const since = { gt: daysAfter(now, -ANSWERS_SHOWN_DAYS) };
  const invitations = await clinicDb.clinicInvitation.findMany({
    where: {
      OR: [
        { status: "PENDING", expiresAt: { gt: now } },
        { acceptedAt: since },
        { rejectedAt: since },
      ],
    },
    orderBy: { id: "desc" },
    take: MAX_PAGE_SIZE,
    select: {
      id: true,
      email: true,
      memberRole: true,
      status: true,
      expiresAt: true,
      acceptedAt: true,
      rejectedAt: true,
    },
  });
  return invitations.map(({ acceptedAt, rejectedAt, ...invitation }) => ({
    ...invitation,
    answeredAt: acceptedAt ?? rejectedAt,
  }));
}

/**
 * Asks someone to join, by email and, for a doctor, in the app. They are a member once they accept. A new
 * invitation replaces one that has no answer yet.
 */
export async function inviteMember(
  { actor, clinicId, clinicDb }: ClinicContext,
  { email, memberRole }: MemberInvitation,
) {
  if (!actor.actorUserId) throw notFound();
  const isMember = await clinicDb.clinicMember.count({
    where: {
      status: "ACTIVE",
      user: { email: { equals: email, mode: "insensitive" } },
    },
  });
  if (isMember)
    throw new TRPCError({ code: "CONFLICT", message: "ALREADY_MEMBER" });
  // So nobody's inbox is filled.
  if (!(await takeAttempt("clinic-invite", [`${clinicId}:${email}`])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_ATTEMPTS",
    });

  const { token, ...secret } = createInvitation();
  const { id } = await clinicDb.$transaction(async (tx) => {
    // One at a time in a clinic, so nobody has two that wait. Raw: Prisma can't lock a row.
    await tx.$executeRaw`
      SELECT id FROM clinics WHERE id = ${clinicId}::uuid FOR NO KEY UPDATE`;
    await tx.clinicInvitation.deleteMany({
      where: { email, status: "PENDING" },
    });
    return tx.clinicInvitation.create({
      data: {
        clinicId,
        email,
        memberRole,
        invitedById: actor.actorUserId!,
        ...secret,
      },
      select: { id: true },
    });
  });
  try {
    await sendInvitation(actor.actorUserId, email, token);
  } catch (error) {
    // It would look like it was sent.
    await clinicDb.clinicInvitation.deleteMany({ where: { id } });
    throw error;
  }
  if (memberRole !== "DOCTOR") return;
  const clinic = await clinicDb.clinic.findUniqueOrThrow({
    where: { id: clinicId },
    select: { nameAr: true, nameEn: true },
  });
  await db.$transaction((tx) => notifyInvited(tx, { email, clinic }));
}

export async function cancelInvitation(
  { clinicDb }: ClinicContext,
  invitationId: string,
) {
  const { count } = await clinicDb.clinicInvitation.deleteMany({
    where: { id: invitationId, status: "PENDING" },
  });
  if (!count) throw notFound();
}

/** Where someone usually works. The branch is that of the room. */
export async function assignRoom(
  { clinicDb }: ClinicContext,
  memberId: string,
  roomId: string | null,
) {
  const room =
    roomId &&
    (await clinicDb.room.findFirst({
      where: { id: roomId, isActive: true },
      select: { branchId: true },
    }));
  if (roomId && !room) throw notFound();
  await clinicDb.clinicMember.update({
    where: { id: memberId, status: "ACTIVE" },
    data: {
      defaultRoomId: roomId,
      ...(room && { defaultBranchId: room.branchId }),
    },
    select: { id: true },
  });
}

/**
 * They lose access at once, and patients can't book them here any more. Visits that are already booked
 * stay, so this returns how many there are.
 */
export async function removeMember(
  { actor, clinicDb }: ClinicContext,
  memberId: string,
) {
  const member = await clinicDb.clinicMember.findFirst({
    // A clinic always has its owner.
    where: { id: memberId, status: "ACTIVE", memberRole: { not: "OWNER" } },
    select: {
      userId: true,
      memberRole: true,
      user: { select: { doctor: { select: { id: true } } } },
    },
  });
  if (!member) throw notFound();
  await clinicDb.$transaction(async (tx) => {
    await tx.clinicMember.update({
      where: { id: memberId },
      data: { status: "REMOVED", defaultBranchId: null, defaultRoomId: null },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "ROLE_CHANGED",
        resourceType: "clinic_member",
        resourceId: memberId,
        metadata: { previousRole: ROLE_IN_CLINIC[member.memberRole] },
      },
      tx,
    );
  });
  const doctorId = member.user.doctor?.id;
  if (!doctorId) return { bookedCount: 0 };
  const [bookedCount] = await Promise.all([
    clinicDb.appointment.count({
      where: {
        doctorId,
        status: { in: [...ACTIVE_VISITS] },
        deletedAt: null,
        startsAt: { gt: new Date() },
      },
    }),
    forgetSlots(doctorId),
    forgetDirectory(),
  ]);
  return { bookedCount };
}
