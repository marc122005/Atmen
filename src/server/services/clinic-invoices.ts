import "server-only";

import { TRPCError } from "@trpc/server";

import type { Locale } from "~/i18n/config";
import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import type { ClinicBranch } from "~/schemas/clinic-calendar";
import type {
  CreditNote,
  InvoicePayment,
  InvoicesInput,
  NewInvoice,
} from "~/schemas/clinic-invoice";
import { pageArgs, toPage } from "~/server/lib/pagination";
import { renderInvoicePdf } from "~/server/pdf/invoice";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { containing } from "~/server/services/medical-record";
import type { InvoiceStatus } from "../../../generated/prisma/enums";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/** How far back a visit can still get its invoice. */
const BILLABLE_DAYS = 30;
const MAX_BILLABLE = 100;
/** What fits in the database's integers. */
const MAX_TOTAL_PIASTERS = 2_147_483_647;

const UNPAID: InvoiceStatus[] = ["ISSUED", "PARTIALLY_PAID"];

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
/** Someone else changed it first. */
const changed = () =>
  new TRPCError({ code: "CONFLICT", message: "INVOICE_CHANGED" });

type Names = { nameAr: string; nameEn: string };

/**
 * An item keeps the name of its service as it was, because an invoice doesn't change later (PAY-05). In
 * both languages, one on each line, because it can be printed in both.
 */
const toDescription = ({ nameAr, nameEn }: Names) =>
  [nameAr, nameEn].map((name) => name.replace(/\s+/g, " ")).join("\n");
const readDescription = (description: string): Names => {
  const [nameAr = "", nameEn = nameAr] = description.split("\n");
  return { nameAr, nameEn };
};

const isLate = (
  { status, dueAt }: { status: InvoiceStatus; dueAt: Date | null },
  now = new Date(),
) => UNPAID.includes(status) && dueAt !== null && dueAt < now;

const PERSON = {
  patient: { select: { fullName: true } },
  clinicPatient: { select: { fullName: true } },
} as const;
/** The name the clinic knows. */
const getName = ({
  patient,
  clinicPatient,
}: Record<keyof typeof PERSON, { fullName: string } | null>) =>
  (clinicPatient ?? patient)?.fullName ?? "";

/** The newest first. */
export async function listInvoices(
  { clinicDb }: ClinicContext,
  { branchId, filter, search, ...page }: InvoicesInput,
) {
  const text = search ? containing(search) : null;
  const rows = await clinicDb.invoice.findMany({
    ...pageArgs(page),
    where: {
      branchId,
      ...(filter === "UNPAID" && { status: { in: UNPAID } }),
      ...(filter === "PAID" && { status: "PAID" }),
      ...(text && {
        OR: [
          { number: text },
          { clinicPatient: { fullName: text } },
          { clinicPatientId: null, patient: { fullName: text } },
        ],
      }),
    },
    orderBy: { id: "desc" },
    select: {
      id: true,
      number: true,
      status: true,
      totalPiasters: true,
      dueAt: true,
      paidAt: true,
      ...PERSON,
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
      totalPiasters: invoice.totalPiasters,
      dueAt: invoice.dueAt,
      paidAt: invoice.paidAt,
      patientName: getName(invoice),
      isLate: isLate(invoice),
    })),
    nextCursor,
  };
}

/** Visits that happened and have no invoice, and what can be put on one. */
export async function getBillable(
  { clinicDb }: ClinicContext,
  { branchId }: ClinicBranch,
) {
  const [visits, services] = await Promise.all([
    clinicDb.appointment.findMany({
      where: {
        branchId,
        status: { in: ["CHECKED_IN", "IN_PROGRESS", "COMPLETED"] },
        startsAt: { gte: daysAfter(new Date(), -BILLABLE_DAYS) },
        invoices: { none: { deletedAt: null } },
      },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      take: MAX_BILLABLE,
      select: {
        id: true,
        startsAt: true,
        feePiasters: true,
        doctor: { select: { user: { select: { name: true } } } },
        ...PERSON,
      },
    }),
    clinicDb.clinicService.findMany({
      where: { isActive: true },
      orderBy: { id: "asc" },
      select: { id: true, nameAr: true, nameEn: true, pricePiasters: true },
    }),
  ]);
  return {
    visits: visits.map(({ doctor, ...visit }) => ({
      id: visit.id,
      startsAt: visit.startsAt,
      feePiasters: visit.feePiasters,
      doctorName: doctor.user.name,
      patientName: getName(visit),
    })),
    services,
  };
}

/** Everything on one invoice. */
export async function getInvoice(
  { clinicDb }: ClinicContext,
  invoiceId: string,
) {
  const invoice = await clinicDb.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      number: true,
      status: true,
      totalPiasters: true,
      paidPiasters: true,
      issuedAt: true,
      dueAt: true,
      paidAt: true,
      ...PERSON,
      clinic: { select: { nameAr: true, nameEn: true } },
      branch: { select: { name: true, addressLine: true } },
      appointment: {
        select: {
          startsAt: true,
          doctor: { select: { user: { select: { name: true } } } },
        },
      },
      items: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          description: true,
          quantity: true,
          unitPricePiasters: true,
          totalPiasters: true,
        },
      },
      payments: {
        where: { status: "SUCCEEDED" },
        orderBy: { id: "asc" },
        select: { id: true, method: true, amountPiasters: true, paidAt: true },
      },
      refunds: {
        where: { status: "SUCCEEDED" },
        orderBy: { id: "asc" },
        select: {
          id: true,
          amountPiasters: true,
          reason: true,
          createdAt: true,
        },
      },
    },
  });
  if (!invoice) throw notFound();
  const { appointment, items, refunds, patient, clinicPatient, ...rest } =
    invoice;
  return {
    ...rest,
    isLate: isLate(invoice),
    patientName: getName({ patient, clinicPatient }),
    visit: appointment && {
      startsAt: appointment.startsAt,
      doctorName: appointment.doctor.user.name,
    },
    items: items.map(({ description, ...item }) => ({
      ...item,
      ...readDescription(description),
    })),
    creditNotes: refunds,
    creditedPiasters: refunds.reduce(
      (sum, { amountPiasters }) => sum + amountPiasters,
      0,
    ),
  };
}
export type InvoiceDetails = Awaited<ReturnType<typeof getInvoice>>;

/**
 * An invoice for a visit. Its prices are those of the clinic's services and the visit's own fee, never
 * from the browser (PAY-04). The visit is marked in the same transaction.
 */
export async function createInvoice(
  { actor, clinicId, clinicDb }: ClinicContext,
  { appointmentId, withFee, services, dueOn }: NewInvoice,
) {
  return clinicDb.$transaction(async (tx) => {
    // One invoice at a time in a clinic, so each gets the next number. Raw: Prisma can't lock a row.
    await tx.$executeRaw`
      SELECT id FROM clinics WHERE id = ${clinicId}::uuid FOR NO KEY UPDATE`;
    const visit = await tx.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        branchId: true,
        patientId: true,
        clinicPatientId: true,
        status: true,
        feePiasters: true,
        invoices: { where: { deletedAt: null }, select: { id: true } },
      },
    });
    if (!visit) throw notFound();
    if (
      visit.invoices.length > 0 ||
      !["CHECKED_IN", "IN_PROGRESS", "COMPLETED"].includes(visit.status) ||
      (withFee && visit.feePiasters === null)
    )
      throw changed();

    const prices = await tx.clinicService.findMany({
      where: {
        id: { in: services.map(({ serviceId }) => serviceId) },
        isActive: true,
      },
      select: { id: true, nameAr: true, nameEn: true, pricePiasters: true },
    });
    const items: {
      /** Null for the doctor's fee, which isn't one of the services. */
      serviceId: string | null;
      description: string;
      quantity: number;
      unitPricePiasters: number;
      totalPiasters: number;
    }[] = services.map(({ serviceId, quantity }) => {
      const service = prices.find(({ id }) => id === serviceId);
      if (!service) throw changed();
      return {
        serviceId,
        description: toDescription(service),
        quantity,
        unitPricePiasters: service.pricePiasters,
        totalPiasters: service.pricePiasters * quantity,
      };
    });
    if (withFee && visit.feePiasters !== null)
      items.unshift({
        serviceId: null,
        description: toDescription({
          nameAr: ar.clinicFinance.consultation,
          nameEn: en.clinicFinance.consultation,
        }),
        quantity: 1,
        unitPricePiasters: visit.feePiasters,
        totalPiasters: visit.feePiasters,
      });
    const total = items.reduce((sum, item) => sum + item.totalPiasters, 0);
    if (total > MAX_TOTAL_PIASTERS)
      throw new TRPCError({ code: "BAD_REQUEST", message: "TOTAL_TOO_HIGH" });

    // Also the cancelled ones: a number is never used again.
    const [{ count }] = await tx.$queryRaw<[{ count: number }]>`
      SELECT count(*)::int AS count FROM invoices
      WHERE clinic_id = ${clinicId}::uuid`;
    const now = new Date();
    const { id } = await tx.invoice.create({
      data: {
        clinicId,
        branchId: visit.branchId,
        patientId: visit.patientId,
        clinicPatientId: visit.clinicPatientId,
        appointmentId,
        number: `INV-${String(count + 1).padStart(4, "0")}`,
        // There is nothing to pay for a free visit.
        status: total > 0 ? "ISSUED" : "PAID",
        paidAt: total > 0 ? null : now,
        subtotalPiasters: total,
        totalPiasters: total,
        issuedAt: now,
        dueAt: fromCairoLocal(dueOn, "23:59"),
        createdById: actor.actorUserId!,
      },
      select: { id: true },
    });
    await tx.invoiceItem.createMany({
      data: items.map((item) => ({ ...item, clinicId, invoiceId: id })),
    });
    const [main] = services;
    if (main)
      await tx.appointment.update({
        where: { id: appointmentId },
        data: { serviceId: main.serviceId },
        select: { id: true },
      });
    return { id };
  });
}

/**
 * The invoice of a visit that was just completed, for the doctor's fee and due today. Asking again gives the
 * same one, such as after a refresh, and so does a visit that the desk has billed already.
 */
export async function createVisitInvoice(
  context: ClinicContext,
  appointmentId: string,
): Promise<{ id: string }> {
  const findVisit = () =>
    context.clinicDb.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        status: true,
        feePiasters: true,
        invoices: { where: { deletedAt: null }, select: { id: true } },
      },
    });
  const visit = await findVisit();
  if (!visit) throw notFound();
  if (visit.invoices[0]) return visit.invoices[0];
  if (visit.status !== "COMPLETED") throw changed();
  // The desk has to choose what to bill.
  if (visit.feePiasters === null)
    throw new TRPCError({ code: "BAD_REQUEST", message: "NO_FEE" });
  try {
    return await createInvoice(context, {
      appointmentId,
      withFee: true,
      services: [],
      dueOn: toCairo(new Date()).date,
    });
  } catch (error) {
    // Made by the same request a moment ago, or by someone else at the desk.
    const invoice = (await findVisit())?.invoices[0];
    if (invoice) return invoice;
    throw error;
  }
}

type Transaction = Parameters<
  Parameters<ClinicContext["clinicDb"]["$transaction"]>[0]
>[0];

/** Locks it until the transaction ends, so two people can't change it at once. */
async function lockInvoice(
  tx: Transaction,
  clinicId: string,
  invoiceId: string,
) {
  await tx.$executeRaw`
    SELECT id FROM invoices
    WHERE id = ${invoiceId}::uuid AND clinic_id = ${clinicId}::uuid
    FOR UPDATE`;
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: { status: true, totalPiasters: true, paidPiasters: true },
  });
  if (!invoice) throw notFound();
  return invoice;
}

/** The desk took everything that was left to pay. */
export async function payInvoice(
  { actor, clinicId, clinicDb }: ClinicContext,
  { invoiceId, method }: InvoicePayment,
): Promise<void> {
  await clinicDb.$transaction(async (tx) => {
    const { status, totalPiasters, paidPiasters } = await lockInvoice(
      tx,
      clinicId,
      invoiceId,
    );
    if (!UNPAID.includes(status)) throw changed();
    const paidAt = new Date();
    await tx.payment.create({
      data: {
        clinicId,
        invoiceId,
        method,
        amountPiasters: totalPiasters - paidPiasters,
        status: "SUCCEEDED",
        paidAt,
        receivedById: actor.actorUserId,
      },
      select: { id: true },
    });
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: "PAID", paidPiasters: totalPiasters, paidAt },
      select: { id: true },
    });
  });
}

/** For a mistake nobody has paid yet. The row stays, and the visit can get a new invoice. */
export async function cancelInvoice(
  { clinicId, clinicDb }: ClinicContext,
  invoiceId: string,
): Promise<void> {
  await clinicDb.$transaction(async (tx) => {
    const { status, paidPiasters } = await lockInvoice(tx, clinicId, invoiceId);
    if (status !== "ISSUED" || paidPiasters > 0) throw changed();
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: "VOID", deletedAt: new Date() },
      select: { id: true },
    });
  });
}

/** Corrects a paid invoice, which itself never changes (PAY-05): the desk gave this much back. */
export async function creditInvoice(
  { actor, clinicId, clinicDb }: ClinicContext,
  { invoiceId, amountPiasters, reason, creditedPiasters }: CreditNote,
): Promise<void> {
  await clinicDb.$transaction(async (tx) => {
    const { status, paidPiasters } = await lockInvoice(tx, clinicId, invoiceId);
    const { _sum } = await tx.refund.aggregate({
      where: { invoiceId, status: { in: ["PENDING", "SUCCEEDED"] } },
      _sum: { amountPiasters: true },
    });
    const credited = _sum.amountPiasters ?? 0;
    if (status !== "PAID" || credited !== creditedPiasters) throw changed();
    if (amountPiasters > paidPiasters - credited)
      throw new TRPCError({ code: "BAD_REQUEST", message: "CREDIT_TOO_HIGH" });
    const payments = await tx.payment.findMany({
      where: { invoiceId, status: "SUCCEEDED" },
      select: { id: true },
    });
    await tx.refund.create({
      data: {
        clinicId,
        invoiceId,
        paymentId: payments.length === 1 ? payments[0]!.id : null,
        amountPiasters,
        reason,
        status: "SUCCEEDED",
        createdById: actor.actorUserId!,
      },
      select: { id: true },
    });
  });
}

/** To print, or to send to the patient. */
export async function printInvoice(
  clinic: ClinicContext,
  invoiceId: string,
  locale: Locale,
) {
  const pdf = await renderInvoicePdf(
    await getInvoice(clinic, invoiceId),
    locale,
  );
  return { pdf: pdf.toString("base64") };
}
