import "server-only";

import {
  addExpenseSchema,
  expenseIdSchema,
  expensesSchema,
  exportFinanceSchema,
  financePeriodSchema,
} from "~/schemas/clinic-finance";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  addExpense,
  exportFinance,
  getFinanceReport,
  listExpenses,
  removeExpense,
} from "~/server/services/clinic-finance";

const ownerProcedure = clinicProcedure.use(
  requirePermission("finances:manage"),
);

/** What the clinic earns and spends. Salaries are in it, so only for the owner. */
export const clinicFinanceRouter = createTRPCRouter({
  report: ownerProcedure
    .input(financePeriodSchema)
    .query(({ ctx, input }) => getFinanceReport(ctx, input)),
  expenses: ownerProcedure
    .input(expensesSchema)
    .query(({ ctx, input }) => listExpenses(ctx, input)),
  addExpense: ownerProcedure
    .input(addExpenseSchema)
    .mutation(({ ctx, input }) => addExpense(ctx, input)),
  removeExpense: ownerProcedure
    .input(expenseIdSchema)
    .mutation(({ ctx, input }) => removeExpense(ctx, input.expenseId)),
  // A mutation, so the file isn't kept in the browser's cache.
  export: ownerProcedure
    .input(exportFinanceSchema)
    .mutation(({ ctx, input }) => exportFinance(ctx, input)),
});
