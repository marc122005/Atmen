import "server-only";

import { TRPCError } from "@trpc/server";

import { toCsv } from "~/lib/csv";
import { movePeriod } from "~/lib/schedule-range";
import { addDays, datesBetween, fromCairoLocal, toCairo } from "~/lib/time";
import type {
  ExpensesInput,
  FinanceExport,
  FinancePeriod,
  NewExpense,
} from "~/schemas/clinic-finance";
import { pageArgs, toPage } from "~/server/lib/pagination";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { Prisma } from "../../../generated/prisma/client";
import type { ExpenseCategory } from "../../../generated/prisma/enums";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const PIASTERS_PER_POUND = 100;
const MONTHS_SHOWN = 6;
const MESSAGES = { ar, en };

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

const startOf = (date: string) => fromCairoLocal(date, "00:00");

/** The first days of the last months, with this one. */
function getMonths() {
  const months = [`${toCairo(new Date()).date.slice(0, 8)}01`];
  while (months.length < MONTHS_SHOWN)
    months.unshift(movePeriod("month", months[0]!, -1));
  return months;
}

/**
 * What came in and what was given back in one branch, as amounts with their moment. Raw SQL isn't
 * limited to the clinic by `clinicDb`, so it says `clinic_id` itself (AUTHZ-06).
 */
const moneyOf = (clinicId: string, branchId: string) => Prisma.sql`
  SELECT p.amount_piasters AS amount, p.paid_at AS at
  FROM payments p
  JOIN invoices i ON i.clinic_id = p.clinic_id AND i.id = p.invoice_id
  WHERE p.clinic_id = ${clinicId}::uuid AND i.branch_id = ${branchId}::uuid
    AND p.status = 'SUCCEEDED'
  UNION ALL
  SELECT -r.amount_piasters, r.created_at
  FROM refunds r
  JOIN invoices i ON i.clinic_id = r.clinic_id AND i.id = r.invoice_id
  WHERE r.clinic_id = ${clinicId}::uuid AND i.branch_id = ${branchId}::uuid
    AND r.status = 'SUCCEEDED'`;

/** The money of one branch in a period. The database adds it up, not JavaScript (DATA-16). */
export async function getFinanceReport(
  { clinicId, clinicDb }: ClinicContext,
  { branchId, from, to }: FinancePeriod,
) {
  const days = datesBetween(from, to).length;
  const [start, end] = [startOf(from), startOf(addDays(to, 1))];
  const before = startOf(addDays(from, -days));
  const monthStarts = getMonths();
  const money = moneyOf(clinicId, branchId);

  const [[totals], months, categories, [unpaid]] = await Promise.all([
    clinicDb.$queryRaw<[{ income: bigint; incomeBefore: bigint }]>`
      SELECT
        coalesce(sum(amount) FILTER (WHERE at >= ${start}), 0)::bigint AS "income",
        coalesce(sum(amount) FILTER (WHERE at < ${start}), 0)::bigint AS "incomeBefore"
      FROM (${money}) AS money
      WHERE at >= ${before} AND at < ${end}`,
    clinicDb.$queryRaw<{ month: string; income: bigint }[]>`
      SELECT
        to_char(at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-01') AS "month",
        sum(amount)::bigint AS "income"
      FROM (${money}) AS money
      WHERE at >= ${startOf(monthStarts[0]!)}
      GROUP BY 1`,
    clinicDb.$queryRaw<{ category: ExpenseCategory; amount: bigint }[]>`
      SELECT category::text AS "category", sum(amount_piasters)::bigint AS "amount"
      FROM expenses
      WHERE clinic_id = ${clinicId}::uuid AND branch_id = ${branchId}::uuid
        AND spent_on BETWEEN ${from}::date AND ${to}::date
      GROUP BY expenses.category
      ORDER BY 2 DESC, 1`,
    clinicDb.$queryRaw<[{ amount: bigint; count: number }]>`
      SELECT
        coalesce(sum(total_piasters - paid_piasters), 0)::bigint AS "amount",
        count(*)::int AS "count"
      FROM invoices
      WHERE clinic_id = ${clinicId}::uuid AND branch_id = ${branchId}::uuid
        AND status IN ('ISSUED', 'PARTIALLY_PAID') AND deleted_at IS NULL`,
  ]);

  const income = Number(totals.income);
  const incomeBefore = Number(totals.incomeBefore);
  const byCategory = categories.map(({ category, amount }) => ({
    category,
    amount: Number(amount),
  }));
  const expenses = byCategory.reduce((sum, { amount }) => sum + amount, 0);
  return {
    days,
    income,
    /** In percent, compared to as many days before. Null when nothing came in then. */
    incomeChange:
      incomeBefore > 0
        ? Math.round(((income - incomeBefore) / incomeBefore) * 100)
        : null,
    expenses,
    byCategory,
    profit: income - expenses,
    /** Whenever they were made: they are still open now. */
    unpaid: { amount: Number(unpaid.amount), count: unpaid.count },
    months: monthStarts.map((first) => ({
      first,
      income: Number(months.find(({ month }) => month === first)?.income ?? 0),
    })),
  };
}

const inPeriod = ({ branchId, from, to }: FinancePeriod) => ({
  branchId,
  spentOn: { gte: new Date(from), lte: new Date(to) },
});

/** The newest first. */
export async function listExpenses(
  { clinicDb }: ClinicContext,
  { branchId, from, to, ...page }: ExpensesInput,
) {
  const rows = await clinicDb.expense.findMany({
    ...pageArgs(page),
    where: inPeriod({ branchId, from, to }),
    orderBy: [{ spentOn: "desc" }, { id: "desc" }],
    select: {
      id: true,
      category: true,
      amountPiasters: true,
      spentOn: true,
      note: true,
      member: { select: { user: { select: { name: true } } } },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(({ member, ...expense }) => ({
      ...expense,
      paidTo: member?.user.name ?? null,
    })),
    nextCursor,
  };
}

export async function addExpense(
  { actor, clinicId, clinicDb }: ClinicContext,
  { branchId, category, memberId, spentOn, note, amountPiasters }: NewExpense,
): Promise<void> {
  const paidTo = category === "SALARY" ? memberId : null;
  const [branch, member] = await Promise.all([
    clinicDb.clinicBranch.findUnique({
      where: { id: branchId },
      select: { id: true },
    }),
    paidTo &&
      clinicDb.clinicMember.findUnique({
        where: { id: paidTo },
        select: { id: true },
      }),
  ]);
  if (!branch || (paidTo && !member)) throw notFound();
  await clinicDb.expense.create({
    data: {
      clinicId,
      branchId,
      category,
      amountPiasters,
      spentOn: new Date(spentOn),
      memberId: paidTo,
      note: note || null,
      createdById: actor.actorUserId!,
    },
    select: { id: true },
  });
}

/** For one written down by mistake. */
export async function removeExpense(
  { clinicDb }: ClinicContext,
  expenseId: string,
): Promise<void> {
  const { count } = await clinicDb.expense.deleteMany({
    where: { id: expenseId },
  });
  if (!count) throw notFound();
}

/** Every payment, credit note and expense of a period, for a spreadsheet. Without names of patients. */
export async function exportFinance(
  { clinicDb }: ClinicContext,
  { locale, ...period }: FinanceExport,
) {
  const { branchId, from, to } = period;
  const during = { gte: startOf(from), lt: startOf(addDays(to, 1)) };
  const of = { status: "SUCCEEDED", invoice: { branchId } } as const;
  const number = { invoice: { select: { number: true } } } as const;
  const [payments, refunds, expenses] = await Promise.all([
    clinicDb.payment.findMany({
      where: { ...of, paidAt: during },
      select: { paidAt: true, method: true, amountPiasters: true, ...number },
    }),
    clinicDb.refund.findMany({
      where: { ...of, createdAt: during },
      select: {
        createdAt: true,
        reason: true,
        amountPiasters: true,
        ...number,
      },
    }),
    clinicDb.expense.findMany({
      where: inPeriod(period),
      select: {
        spentOn: true,
        category: true,
        note: true,
        amountPiasters: true,
      },
    }),
  ]);
  const { report, method } = MESSAGES[locale].clinicFinance;
  const { csv } = report;
  const pounds = (piasters: number) => piasters / PIASTERS_PER_POUND;
  const rows = [
    ...payments.map((row) => [
      toCairo(row.paidAt!).date,
      csv.payment,
      row.invoice.number,
      method[row.method],
      "",
      pounds(row.amountPiasters),
    ]),
    ...refunds.map((row) => [
      toCairo(row.createdAt).date,
      csv.creditNote,
      row.invoice.number,
      "",
      row.reason,
      pounds(-row.amountPiasters),
    ]),
    ...expenses.map((row) => [
      row.spentOn.toISOString().slice(0, 10),
      csv.expense,
      "",
      report.category[row.category],
      row.note ?? "",
      pounds(-row.amountPiasters),
    ]),
  ].sort(([a], [b]) => String(a).localeCompare(String(b)));
  return {
    csv: toCsv([
      [csv.date, csv.type, csv.invoice, csv.kind, csv.note, csv.amount],
      ...rows,
    ]),
  };
}
