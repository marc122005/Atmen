import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fromCairoLocal, toCairo } from "~/lib/time";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  addExpense,
  exportFinance,
  getFinanceReport,
  listExpenses,
  removeExpense,
} from "~/server/services/clinic-finance";
import { catchEmails } from "~/server/test/auth-client";
import { signUp } from "~/server/test/callers";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";

vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

afterEach(() => vi.unstubAllGlobals());

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;

const contextOf = ({ clinicId, ownerId }: Clinic) => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER" as const,
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});
const november = () => ({
  branchId: a.branchId,
  from: "2026-11-01",
  to: "2026-11-30",
});

const pay = (
  { clinicId, invoiceId }: Clinic,
  amountPiasters: number,
  paidAt: Date,
  status: "SUCCEEDED" | "FAILED" = "SUCCEEDED",
) =>
  db.payment.create({
    data: {
      clinicId,
      invoiceId,
      method: "CASH",
      status,
      amountPiasters,
      paidAt,
    },
  });
const giveBack = (amountPiasters: number, createdAt: Date) =>
  db.refund.create({
    data: {
      clinicId: a.clinicId,
      invoiceId: a.invoiceId,
      amountPiasters,
      reason: "=A1+1",
      status: "SUCCEEDED",
      createdById: a.ownerId,
      createdAt,
    },
  });
const spend = (
  category: "RENT" | "SALARY" | "SUPPLIES",
  amountPiasters: number,
  spentOn: string,
  clinic = a,
) =>
  addExpense(contextOf(clinic), {
    branchId: clinic.branchId,
    category,
    amountPiasters,
    spentOn,
    memberId: clinic.memberId,
    note: "",
  });

/** A month with everything that is easy to count wrong. */
async function makeNovember() {
  // The first and the last minute of the month in Cairo, and the ones next to them.
  await pay(a, 10_000, fromCairoLocal("2026-11-01", "00:00"));
  await pay(a, 25_050, fromCairoLocal("2026-11-30", "23:59"));
  await pay(a, 40_000, fromCairoLocal("2026-10-31", "23:59"));
  await pay(a, 70_000, fromCairoLocal("2026-12-01", "00:00"));
  await pay(a, 500_000, fromCairoLocal("2026-11-10", "12:00"), "FAILED");
  await pay(b, 900_000, fromCairoLocal("2026-11-10", "12:00"));
  await giveBack(5_050, fromCairoLocal("2026-11-20", "12:00"));
  await spend("RENT", 12_000, "2026-11-01");
  await spend("SALARY", 9_000, "2026-11-30");
  await spend("SALARY", 4_000, "2026-11-15");
  await spend("SUPPLIES", 1_000, "2026-12-01");
  await spend("RENT", 77_000, "2026-11-10", b);
}

beforeEach(async () => {
  a = await createTestClinic("a");
  b = await createTestClinic("b");
});

describe("the report", () => {
  it("is the same as counting a month by hand", async () => {
    await makeNovember();
    await db.invoice.update({
      where: { id: a.invoiceId },
      data: {
        status: "PARTIALLY_PAID",
        totalPiasters: 150_000,
        paidPiasters: 30_000,
      },
    });
    const report = await getFinanceReport(contextOf(a), november());
    expect(report).toMatchObject({
      days: 30,
      // 100 + 250.50 - 50.50 pounds.
      income: 30_000,
      // 400 pounds in the 30 days before.
      incomeChange: -25,
      // 120 + 90 + 40 pounds.
      expenses: 25_000,
      byCategory: [
        { category: "SALARY", amount: 13_000 },
        { category: "RENT", amount: 12_000 },
      ],
      profit: 5_000,
      unpaid: { amount: 120_000, count: 1 },
    });
  });

  it("has six months, up to this one", async () => {
    const { date } = toCairo(new Date());
    await pay(a, 12_300, new Date());
    const { months } = await getFinanceReport(contextOf(a), november());
    expect(months).toHaveLength(6);
    expect(months.at(-1)).toEqual({
      first: `${date.slice(0, 8)}01`,
      income: 12_300,
    });
    expect(months[0]!.income).toBe(0);
  });

  it("shows another clinic nothing (AUTHZ-06)", async () => {
    await makeNovember();
    const other = contextOf(b);
    expect(await getFinanceReport(other, november())).toMatchObject({
      income: 0,
      expenses: 0,
      unpaid: { amount: 0, count: 0 },
    });
    expect(
      (await listExpenses(other, { ...november(), limit: 20 })).items,
    ).toEqual([]);
    const { csv } = await exportFinance(other, { ...november(), locale: "en" });
    expect(csv.trim().split("\r\n")).toHaveLength(1);
  });
});

describe("expenses", () => {
  it("are added, listed and removed", async () => {
    await spend("SALARY", 9_000, "2026-11-30");
    await spend("RENT", 12_000, "2026-11-01");
    const list = async () =>
      (await listExpenses(contextOf(a), { ...november(), limit: 20 })).items;
    const items = await list();
    expect(items).toMatchObject([
      { category: "SALARY", amountPiasters: 9_000, paidTo: "Owner a" },
      // Only a salary is paid to someone.
      { category: "RENT", paidTo: null },
    ]);
    const { id } = items[0]!;
    await expect(removeExpense(contextOf(b), id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await removeExpense(contextOf(a), id);
    expect(await list()).toHaveLength(1);
  });

  it("need a branch and a member of the same clinic", async () => {
    const expense = {
      branchId: a.branchId,
      category: "SALARY" as const,
      amountPiasters: 1,
      spentOn: "2026-11-01",
      memberId: b.memberId,
      note: "",
    };
    const refused = { code: "NOT_FOUND" };
    await expect(addExpense(contextOf(a), expense)).rejects.toMatchObject(
      refused,
    );
    await expect(addExpense(contextOf(b), expense)).rejects.toMatchObject(
      refused,
    );
  });
});

it("exports every row, in order, and no formulas", async () => {
  await makeNovember();
  const { csv } = await exportFinance(contextOf(a), {
    ...november(),
    locale: "en",
  });
  const [header, ...rows] = csv.trim().split("\r\n");
  expect(header).toContain('"Amount (EGP)"');
  expect(rows).toHaveLength(6);
  expect(rows.map((row) => row.slice(1, 11))).toEqual(
    rows.map((row) => row.slice(1, 11)).sort(),
  );
  // The same as the profit in the report.
  const total = rows
    .map((row) => Number(/"([^"]*)"$/.exec(row)![1]))
    .reduce((sum, amount) => sum + amount, 0);
  expect(total).toBe(50);
  expect(csv).toContain(`"'=A1+1"`);
});

it("is closed to staff, because salaries are in it (AUTHZ-02)", async () => {
  clearAttempts();
  catchEmails();
  const { userId, call } = await signUp("desk@example.test");
  await db.user.update({
    where: { id: userId },
    data: { role: "CLINIC_STAFF", twoFactorEnabled: true },
  });
  await db.clinicMember.create({
    data: {
      clinicId: a.clinicId,
      userId,
      memberRole: "STAFF",
      status: "ACTIVE",
    },
  });
  await db.session.updateMany({
    where: { userId },
    data: { activeClinicId: a.clinicId },
  });
  const { clinicFinance, clinicInvoice } = await call();
  const refused = { code: "FORBIDDEN" };
  await expect(clinicFinance.report(november())).rejects.toMatchObject(refused);
  await expect(
    clinicFinance.expenses({ ...november(), limit: 5 }),
  ).rejects.toMatchObject(refused);
  await expect(
    clinicFinance.export({ ...november(), locale: "en" }),
  ).rejects.toMatchObject(refused);
  // Invoices are their work.
  await clinicInvoice.list({
    branchId: a.branchId,
    filter: "UNPAID",
    limit: 5,
  });
});
