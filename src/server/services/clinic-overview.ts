import "server-only";

import { TRPCError } from "@trpc/server";

import { getRange } from "~/lib/schedule-range";
import {
  addDays,
  datesBetween,
  fromCairoLocal,
  toCairo,
  weekdayOf,
} from "~/lib/time";
import type { ClinicBranch } from "~/schemas/clinic-calendar";
import { getDayHours } from "~/server/services/availability";
import {
  type ClinicContext,
  readOpenDays,
} from "~/server/services/clinic-settings";

const WEEK = 7;

/**
 * The numbers of a branch today. Who is waiting comes from `getClinicDay`, because that is asked for
 * every few seconds and these aren't.
 */
export async function getClinicOverview(
  { clinicDb }: ClinicContext,
  { branchId }: ClinicBranch,
) {
  const branch = await clinicDb.clinicBranch.findUnique({
    where: { id: branchId },
    select: { workingHours: true },
  });
  if (!branch) throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

  const openDays = readOpenDays(branch.workingHours);
  const now = new Date();
  const { date, time } = toCairo(now);
  const week = getRange("week", date);
  /** What was paid, less what was given back. */
  const getIncome = async (day: string, until: Date) => {
    const period = { gte: fromCairoLocal(day, "00:00"), lte: until };
    const of = { status: "SUCCEEDED", invoice: { branchId } } as const;
    const [paid, refunded] = await Promise.all([
      clinicDb.payment.aggregate({
        where: { ...of, paidAt: period },
        _sum: { amountPiasters: true },
      }),
      clinicDb.refund.aggregate({
        where: { ...of, createdAt: period },
        _sum: { amountPiasters: true },
      }),
    ]);
    return (
      (paid._sum.amountPiasters ?? 0) - (refunded._sum.amountPiasters ?? 0)
    );
  };
  const lastWeek = addDays(date, -WEEK);

  const [income, incomeLastWeek, visits, members] = await Promise.all([
    getIncome(date, now),
    // Until the same time, because today isn't over.
    getIncome(lastWeek, fromCairoLocal(lastWeek, time)),
    clinicDb.appointment.findMany({
      where: {
        branchId,
        status: { notIn: ["REQUESTED", "CANCELLED", "DECLINED", "NO_SHOW"] },
        deletedAt: null,
        startsAt: {
          gte: fromCairoLocal(week.from, "00:00"),
          lt: fromCairoLocal(addDays(week.from, WEEK), "00:00"),
        },
      },
      select: { startsAt: true },
    }),
    clinicDb.clinicMember.findMany({
      where: { status: "ACTIVE", user: { doctor: { isNot: null } } },
      orderBy: { id: "asc" },
      select: { user: { select: { doctor: { select: { id: true } } } } },
    }),
  ]);
  const doctors = await Promise.all(
    members.map(async ({ user }) => {
      const doctorId = user.doctor!.id;
      return { doctorId, hours: await getDayHours(doctorId, branchId, date) };
    }),
  );

  const perDay = new Map<string, number>();
  for (const { startsAt } of visits) {
    const day = toCairo(startsAt).date;
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  return {
    openHours:
      openDays.find(({ weekday }) => weekday === weekdayOf(date)) ?? null,
    /** Without any hours, nobody has said when it is open. */
    isClosed:
      openDays.length > 0 &&
      !openDays.some(({ weekday }) => weekday === weekdayOf(date)),
    income,
    /** In percent. Null when nothing was paid last week. */
    incomeChange:
      incomeLastWeek > 0
        ? Math.round(((income - incomeLastWeek) / incomeLastWeek) * 100)
        : null,
    week: datesBetween(week.from, addDays(week.from, WEEK - 1)).map((day) => ({
      date: day,
      count: perDay.get(day) ?? 0,
    })),
    doctorCount: doctors.length,
    onShift: doctors.flatMap(({ doctorId, hours }) =>
      hours ? { doctorId, ...hours } : [],
    ),
  };
}
