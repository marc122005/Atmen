import "server-only";

import {
  billableVisitsSchema,
  createInvoiceSchema,
  creditInvoiceSchema,
  invoiceIdSchema,
  invoicesSchema,
  payInvoiceSchema,
  printInvoiceSchema,
  visitInvoiceSchema,
} from "~/schemas/clinic-invoice";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  cancelInvoice,
  createInvoice,
  createVisitInvoice,
  creditInvoice,
  getBillable,
  getInvoice,
  listInvoices,
  payInvoice,
  printInvoice,
} from "~/server/services/clinic-invoices";

const manageProcedure = clinicProcedure.use(
  requirePermission("invoices:manage"),
);

/** The invoices of the clinic, for its owner and staff. */
export const clinicInvoiceRouter = createTRPCRouter({
  list: manageProcedure
    .input(invoicesSchema)
    .query(({ ctx, input }) => listInvoices(ctx, input)),
  billable: manageProcedure
    .input(billableVisitsSchema)
    .query(({ ctx, input }) => getBillable(ctx, input)),
  get: manageProcedure
    .input(invoiceIdSchema)
    .query(({ ctx, input }) => getInvoice(ctx, input.invoiceId)),
  create: manageProcedure
    .input(createInvoiceSchema)
    .mutation(({ ctx, input }) => createInvoice(ctx, input)),
  createForVisit: manageProcedure
    .input(visitInvoiceSchema)
    .mutation(({ ctx, input }) => createVisitInvoice(ctx, input.appointmentId)),
  pay: manageProcedure
    .input(payInvoiceSchema)
    .mutation(({ ctx, input }) => payInvoice(ctx, input)),
  cancel: manageProcedure
    .input(invoiceIdSchema)
    .mutation(({ ctx, input }) => cancelInvoice(ctx, input.invoiceId)),
  credit: manageProcedure
    .input(creditInvoiceSchema)
    .mutation(({ ctx, input }) => creditInvoice(ctx, input)),
  // A mutation, so the file isn't kept in the browser's cache.
  print: manageProcedure
    .input(printInvoiceSchema)
    .mutation(({ ctx, input }) =>
      printInvoice(ctx, input.invoiceId, input.locale),
    ),
});
