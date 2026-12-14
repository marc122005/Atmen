import { z } from "zod";

import { addDays, toCairo } from "~/lib/time";
import { pageSchema } from "~/schemas/api";
import { typedPounds } from "~/schemas/money";
import { ExpenseCategory } from "../../generated/prisma/enums";

const MAX_DAYS = 366;
const MAX_EXPENSE_PIASTERS = 1_000_000_000;

/** From one date in Cairo to another, with both. */
const periodSchema = z.object({
  branchId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
});
const isPeriod = ({ from, to }: { from: string; to: string }) =>
  from <= to && to < addDays(from, MAX_DAYS);

export const financePeriodSchema = periodSchema.refine(isPeriod);
export type FinancePeriod = z.infer<typeof financePeriodSchema>;

export const expensesSchema = periodSchema
  .extend(pageSchema.shape)
  .refine(isPeriod);
export type ExpensesInput = z.infer<typeof expensesSchema>;

export const exportFinanceSchema = periodSchema
  .extend({ locale: z.enum(["ar", "en"]) })
  .refine(isPeriod);
export type FinanceExport = z.infer<typeof exportFinanceSchema>;

const expenseDetailsSchema = z.object({
  category: z.enum(ExpenseCategory),
  amountPiasters: z.int().positive().max(MAX_EXPENSE_PIASTERS),
  spentOn: z.iso.date().refine((date) => date <= toCairo(new Date()).date),
  /** Who a salary was paid to. */
  memberId: z.uuid().nullable(),
  note: z.string().trim().max(300),
});
export const expenseFormSchema = expenseDetailsSchema.extend({
  amountPiasters: typedPounds.pipe(expenseDetailsSchema.shape.amountPiasters),
});
export type ExpenseDetails = z.infer<typeof expenseDetailsSchema>;

export const addExpenseSchema = expenseDetailsSchema.extend({
  branchId: z.uuid(),
});
export type NewExpense = z.infer<typeof addExpenseSchema>;

export const expenseIdSchema = z.object({ expenseId: z.uuid() });
