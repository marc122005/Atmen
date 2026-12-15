import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { clinicBranchSchema } from "~/schemas/clinic-calendar";
import { typedPounds } from "~/schemas/money";

export const MAX_QUANTITY = 20;
const MAX_ITEMS = 20;

/** What a list of invoices can be limited to. */
export const INVOICE_FILTERS = ["UNPAID", "PAID", "ALL"] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

/** What a desk takes itself. Paying online is another way (PAY-01). */
export const DESK_METHODS = ["CASH", "CARD_POS"] as const;

export const invoicesSchema = pageSchema.extend({
  branchId: z.uuid(),
  filter: z.enum(INVOICE_FILTERS),
  /** Part of a name or of a number. */
  search: z.string().trim().max(100).optional(),
});
export type InvoicesInput = z.infer<typeof invoicesSchema>;

export const billableVisitsSchema = clinicBranchSchema;

export const invoiceIdSchema = z.object({ invoiceId: z.uuid() });

/** No amounts: the server takes them from the visit and the services (PAY-04). */
export const createInvoiceSchema = z
  .object({
    appointmentId: z.uuid(),
    /** The doctor's fee for the visit. */
    withFee: z.boolean(),
    services: z
      .array(
        z.object({
          serviceId: z.uuid(),
          quantity: z.int().min(1).max(MAX_QUANTITY),
        }),
      )
      .max(MAX_ITEMS),
    /** A date in Cairo. */
    dueOn: z.iso.date(),
  })
  .refine(({ withFee, services }) => withFee || services.length > 0)
  .refine(
    ({ services }) =>
      new Set(services.map(({ serviceId }) => serviceId)).size ===
      services.length,
  );
export type NewInvoice = z.infer<typeof createInvoiceSchema>;

/** The visit that was just completed. */
export const visitInvoiceSchema = z.object({ appointmentId: z.uuid() });

export const payInvoiceSchema = invoiceIdSchema.extend({
  method: z.enum(DESK_METHODS),
});
export type InvoicePayment = z.infer<typeof payInvoiceSchema>;

const creditDetailsSchema = z.object({
  amountPiasters: z.int().positive(),
  reason: z.string().trim().min(3).max(300),
});
export const creditFormSchema = creditDetailsSchema.extend({
  amountPiasters: typedPounds.pipe(creditDetailsSchema.shape.amountPiasters),
});
export const creditInvoiceSchema = invoiceIdSchema.extend({
  ...creditDetailsSchema.shape,
  /** What was given back so far, as this person saw it. So sending twice doesn't give it back twice. */
  creditedPiasters: z.int().nonnegative(),
});
export type CreditNote = z.infer<typeof creditInvoiceSchema>;
export type CreditDetails = z.infer<typeof creditDetailsSchema>;

export const printInvoiceSchema = invoiceIdSchema.extend({
  locale: z.enum(["ar", "en"]),
});
