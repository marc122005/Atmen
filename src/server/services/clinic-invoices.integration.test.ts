import { beforeEach, describe, expect, it } from "vitest";

import { addDays, toCairo } from "~/lib/time";
import { createInvoiceSchema, invoicesSchema } from "~/schemas/clinic-invoice";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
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
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor } from "~/server/test/people";

setupTestDatabase();

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
let doctorId: string;
let serviceId: string;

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
const today = () => toCairo(new Date()).date;

let hour = 0;
const addVisit = async (
  status: "CONFIRMED" | "COMPLETED" = "COMPLETED",
  feePiasters: number | null = 40_000,
) => {
  hour += 1;
  const startsAt = new Date(Date.now() - hour * 3_600_000);
  const { id } = await db.appointment.create({
    data: {
      doctorId,
      clinicPatientId: a.clinicPatientId,
      clinicId: a.clinicId,
      branchId: a.branchId,
      bookedById: a.ownerId,
      visitType: "IN_CLINIC",
      source: "CLINIC_DESK",
      status,
      feePiasters,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 15 * 60_000),
    },
  });
  return id;
};
const bill = (appointmentId: string, clinic = a) =>
  createInvoice(contextOf(clinic), {
    appointmentId,
    withFee: true,
    services: [{ serviceId, quantity: 2 }],
    dueOn: today(),
  });

beforeEach(async () => {
  hour = 0;
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  ({ doctorId } = await createTestDoctor("doctor"));
  ({ id: serviceId } = await db.clinicService.create({
    data: {
      clinicId: a.clinicId,
      nameAr: "رسم قلب",
      nameEn: "ECG",
      pricePiasters: 15_050,
      durationMinutes: 10,
    },
  }));
});

describe("the invoice of a visit that was completed", () => {
  const complete = (id: string, clinic = a) =>
    createVisitInvoice(contextOf(clinic), id);

  it("is made from the visit, with its patient, doctor and fee", async () => {
    const { id } = await complete(await addVisit());
    expect(await getInvoice(contextOf(a), id)).toMatchObject({
      status: "ISSUED",
      totalPiasters: 40_000,
      patientName: "a",
      visit: { doctorName: "doctor" },
      items: [{ nameEn: "Consultation", quantity: 1, totalPiasters: 40_000 }],
      isLate: false,
    });
  });

  it("is the same one when it is asked for again, also at the same moment", async () => {
    const visitId = await addVisit();
    const made = await Promise.all([
      complete(visitId),
      complete(visitId),
      complete(visitId),
    ]);
    made.push(await complete(visitId));
    expect(new Set(made.map(({ id }) => id)).size).toBe(1);
    expect(await db.invoice.count({ where: { appointmentId: visitId } })).toBe(
      1,
    );
  });

  it("is the one that the desk made before, also once it is paid", async () => {
    const visitId = await addVisit();
    const { id } = await bill(visitId);
    expect(await complete(visitId)).toEqual({ id });
    await payInvoice(contextOf(a), { invoiceId: id, method: "CASH" });
    expect(await complete(visitId)).toEqual({ id });
  });

  it("needs a completed visit of this clinic, with a fee", async () => {
    await expect(complete(await addVisit("CONFIRMED"))).rejects.toMatchObject({
      message: "INVOICE_CHANGED",
    });
    await expect(
      complete(await addVisit("COMPLETED", null)),
    ).rejects.toMatchObject({ message: "NO_FEE" });
    await expect(complete(await addVisit(), b)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    // Only the one that the test clinic starts with.
    expect(await db.invoice.count({ where: { clinicId: a.clinicId } })).toBe(1);
  });
});

describe("making an invoice", () => {
  it("takes the amounts from the visit and the services (PAY-04)", async () => {
    const visitId = await addVisit();
    const { id } = await bill(visitId);
    // What a service costs later doesn't matter.
    await db.clinicService.update({
      where: { id: serviceId },
      data: { pricePiasters: 1, nameEn: "Other" },
    });
    expect(await getInvoice(contextOf(a), id)).toMatchObject({
      status: "ISSUED",
      number: "INV-0002",
      totalPiasters: 70_100,
      isLate: false,
      patientName: "a",
      items: [
        { nameEn: "Consultation", totalPiasters: 40_000 },
        {
          nameAr: "رسم قلب",
          nameEn: "ECG",
          quantity: 2,
          unitPricePiasters: 15_050,
          totalPiasters: 30_100,
        },
      ],
    });
    expect(
      await db.appointment.findUnique({ where: { id: visitId } }),
    ).toMatchObject({ serviceId });
  });

  it("bills a visit once, also when two people do it together", async () => {
    const visitId = await addVisit();
    const results = await Promise.allSettled([bill(visitId), bill(visitId)]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await db.invoice.count({ where: { appointmentId: visitId } })).toBe(
      1,
    );
  });

  it("gives invoices made together different numbers", async () => {
    const visits = [await addVisit(), await addVisit(), await addVisit()];
    const made = await Promise.all(visits.map((id) => bill(id)));
    const rows = await db.invoice.findMany({
      where: { id: { in: made.map(({ id }) => id) } },
    });
    expect(rows.map(({ number }) => number).sort()).toEqual([
      "INV-0002",
      "INV-0003",
      "INV-0004",
    ]);
  });

  it("refuses a visit that didn't happen, a missing fee and a service out of use", async () => {
    const refused = { code: "CONFLICT", message: "INVOICE_CHANGED" };
    await expect(bill(await addVisit("CONFIRMED"))).rejects.toMatchObject(
      refused,
    );
    await expect(bill(await addVisit("COMPLETED", null))).rejects.toMatchObject(
      refused,
    );
    await db.clinicService.update({
      where: { id: serviceId },
      data: { isActive: false },
    });
    await expect(bill(await addVisit())).rejects.toMatchObject(refused);
  });

  it("needs at least one item, and each service once", () => {
    const base = { appointmentId: a.branchId, withFee: false, dueOn: today() };
    const item = { serviceId, quantity: 1 };
    const check = (services: object[]) =>
      createInvoiceSchema.safeParse({ ...base, services }).success;
    expect(check([])).toBe(false);
    expect(check([item, item])).toBe(false);
    expect(check([{ ...item, quantity: 0 }])).toBe(false);
    expect(check([item])).toBe(true);
  });

  it("stays in its clinic (AUTHZ-06)", async () => {
    const visitId = await addVisit();
    await expect(bill(visitId, b)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const { id } = await bill(visitId);
    const other = contextOf(b);
    const hidden = { code: "NOT_FOUND" };
    await expect(getInvoice(other, id)).rejects.toMatchObject(hidden);
    await expect(cancelInvoice(other, id)).rejects.toMatchObject(hidden);
    await expect(printInvoice(other, id, "en")).rejects.toMatchObject(hidden);
    await expect(
      payInvoice(other, { invoiceId: id, method: "CASH" }),
    ).rejects.toMatchObject(hidden);
    await expect(
      creditInvoice(other, {
        invoiceId: id,
        amountPiasters: 1,
        reason: "test",
        creditedPiasters: 0,
      }),
    ).rejects.toMatchObject(hidden);
    expect((await getBillable(other, { branchId: a.branchId })).visits).toEqual(
      [],
    );
  });
});

describe("after that", () => {
  const list = (input: object) =>
    listInvoices(
      contextOf(a),
      invoicesSchema.parse({ branchId: a.branchId, filter: "ALL", ...input }),
    );

  it("lists by state, name and number", async () => {
    const { id } = await bill(await addVisit());
    const ids = async (input: object) =>
      (await list(input)).items.map((item) => item.id);
    expect(await ids({ filter: "UNPAID" })).toEqual([id]);
    expect(await ids({ filter: "PAID" })).toEqual([]);
    expect(await ids({ search: "inv-0002" })).toEqual([id]);
    expect(await ids({ search: "nobody" })).toEqual([]);
    await payInvoice(contextOf(a), { invoiceId: id, method: "CASH" });
    expect(await ids({ filter: "UNPAID" })).toEqual([]);
    expect(await ids({ filter: "PAID" })).toEqual([id]);
  });

  it("is late after the day it is due", async () => {
    const { id } = await createInvoice(contextOf(a), {
      appointmentId: await addVisit(),
      withFee: true,
      services: [],
      dueOn: addDays(today(), -1),
    });
    expect((await getInvoice(contextOf(a), id)).isLate).toBe(true);
  });

  it("makes room for a new one when it is cancelled", async () => {
    const visitId = await addVisit();
    const { id } = await bill(visitId);
    const getVisits = async () =>
      (await getBillable(contextOf(a), { branchId: a.branchId })).visits.map(
        (visit) => visit.id,
      );
    expect(await getVisits()).toEqual([]);
    await cancelInvoice(contextOf(a), id);
    expect(await getVisits()).toEqual([visitId]);
    const next = await bill(visitId);
    // The number of the cancelled one isn't used again.
    expect((await getInvoice(contextOf(a), next.id)).number).toBe("INV-0003");
  });

  it("doesn't change once it is paid, and is corrected next to it (PAY-05)", async () => {
    const clinic = contextOf(a);
    const { id: invoiceId } = await bill(await addVisit());
    const credit = (amountPiasters: number, creditedPiasters = 0) =>
      creditInvoice(clinic, {
        invoiceId,
        amountPiasters,
        creditedPiasters,
        reason: "Charged twice",
      });
    const refused = { message: "INVOICE_CHANGED" };
    await expect(credit(100)).rejects.toMatchObject(refused);

    const pay = () => payInvoice(clinic, { invoiceId, method: "CARD_POS" });
    const paid = await Promise.allSettled([pay(), pay()]);
    expect(paid.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    await expect(cancelInvoice(clinic, invoiceId)).rejects.toMatchObject(
      refused,
    );

    await expect(credit(70_101)).rejects.toMatchObject({
      message: "CREDIT_TOO_HIGH",
    });
    await credit(15_050);
    // The same one again, after a lost answer.
    await expect(credit(15_050)).rejects.toMatchObject(refused);
    expect(await getInvoice(clinic, invoiceId)).toMatchObject({
      status: "PAID",
      totalPiasters: 70_100,
      paidPiasters: 70_100,
      creditedPiasters: 15_050,
      payments: [{ method: "CARD_POS", amountPiasters: 70_100 }],
      creditNotes: [{ amountPiasters: 15_050, reason: "Charged twice" }],
    });
  });

  it("prints in both languages", async () => {
    const { id } = await bill(await addVisit());
    for (const locale of ["ar", "en"] as const) {
      const { pdf } = await printInvoice(contextOf(a), id, locale);
      expect(Buffer.from(pdf, "base64").subarray(0, 5).toString()).toBe(
        "%PDF-",
      );
    }
  });
});
