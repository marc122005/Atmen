import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import type { Prisma } from "../../../generated/prisma/client";

import { setupTestDatabase } from "./database";

setupTestDatabase();

let nextNumber = 0;
let userId: string;

type Clinic = Awaited<ReturnType<typeof createClinic>>;
let ours: Clinic;
let other: Clinic;

/** A clinic with a service, a walk-in patient, a member, and an appointment. */
const createClinic = async () => {
  const number = ++nextNumber;
  const { id: clinicId } = await db.clinic.create({
    data: {
      ownerUserId: userId,
      nameAr: "عيادة",
      nameEn: "Clinic",
      licenseNumber: `CLINIC-${number}`,
    },
  });
  const service = await db.clinicService.create({
    data: {
      clinicId,
      nameAr: "كشف",
      nameEn: "Visit",
      pricePiasters: 30_000,
      durationMinutes: 30,
    },
  });
  const clinicPatient = await db.clinicPatient.create({
    data: { clinicId, fullName: "Walk-in", createdById: userId },
  });
  const member = await db.clinicMember.create({
    data: { clinicId, userId, memberRole: "OWNER" },
  });
  const doctorUser = await db.user.create({
    data: {
      name: "Test",
      email: `doctor-${number}@example.test`,
      role: "DOCTOR",
    },
  });
  const doctor = await db.doctor.create({
    data: { userId: doctorUser.id, licenseNumber: `DOCTOR-${number}` },
  });
  const appointment = await db.appointment.create({
    data: {
      doctorId: doctor.id,
      clinicId,
      clinicPatientId: clinicPatient.id,
      serviceId: service.id,
      visitType: "IN_CLINIC",
      source: "CLINIC_DESK",
      startsAt: new Date("2026-09-21T10:00:00Z"),
      endsAt: new Date("2026-09-21T10:30:00Z"),
      bookedById: userId,
    },
  });
  return {
    clinicId,
    serviceId: service.id,
    clinicPatientId: clinicPatient.id,
    memberId: member.id,
    appointmentId: appointment.id,
  };
};

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "owner@example.test", role: "CLINIC_OWNER" },
  });
  userId = user.id;
  ours = await createClinic();
  other = await createClinic();
});

const createInvoice = (
  data: Partial<Prisma.InvoiceUncheckedCreateInput> = {},
) =>
  db.invoice.create({
    data: {
      clinicId: ours.clinicId,
      number: `INV-${++nextNumber}`,
      subtotalPiasters: 30_000,
      totalPiasters: 30_000,
      createdById: userId,
      ...data,
    },
  });

const pay = (
  invoiceId: string,
  data: Partial<Prisma.PaymentUncheckedCreateInput> = {},
) =>
  db.payment.create({
    data: {
      invoiceId,
      clinicId: ours.clinicId,
      method: "CASH",
      amountPiasters: 30_000,
      ...data,
    },
  });

const refund = (
  invoiceId: string,
  data: Partial<Prisma.RefundUncheckedCreateInput> = {},
) =>
  db.refund.create({
    data: {
      invoiceId,
      clinicId: ours.clinicId,
      amountPiasters: 30_000,
      reason: "Cancelled",
      createdById: userId,
      ...data,
    },
  });

describe("invoices", () => {
  it("has its own numbers in each clinic", async () => {
    await createInvoice({ number: "1" });
    await expect(createInvoice({ number: "1" })).rejects.toMatchObject({
      code: "P2002",
    });
    await createInvoice({ number: "1", clinicId: other.clinicId });
  });

  it("bills an appointment once, unless the invoice was deleted", async () => {
    const { appointmentId } = ours;
    const { id } = await createInvoice({ appointmentId });
    await expect(createInvoice({ appointmentId })).rejects.toMatchObject({
      code: "P2002",
    });
    await db.invoice.update({ where: { id }, data: { deletedAt: new Date() } });
    await createInvoice({ appointmentId });
  });

  it("refuses impossible amounts", async () => {
    for (const data of [
      { subtotalPiasters: -1 },
      { discountPiasters: -1 },
      { totalPiasters: -1 },
      { paidPiasters: -1 },
    ])
      await expect(createInvoice(data)).rejects.toThrow(
        /invoices_amounts_not_negative/,
      );

    const { id } = await createInvoice();
    await expect(pay(id, { amountPiasters: 0 })).rejects.toThrow(
      /payments_amount_positive/,
    );
    await expect(refund(id, { amountPiasters: -1 })).rejects.toThrow(
      /refunds_amount_positive/,
    );
  });
});

describe("clinics never share money or work", () => {
  it("in invoices, payments, refunds, expenses, tasks and services", async () => {
    const { clinicId } = ours;
    const { id: invoiceId } = await createInvoice();
    const { id: otherInvoiceId } = await createInvoice({
      clinicId: other.clinicId,
    });

    const mixed = [
      () => createInvoice({ clinicPatientId: other.clinicPatientId }),
      () => createInvoice({ appointmentId: other.appointmentId }),
      () => pay(otherInvoiceId),
      () => refund(otherInvoiceId),
      () =>
        db.invoiceItem.create({
          data: {
            clinicId,
            invoiceId,
            serviceId: other.serviceId,
            description: "Visit",
            unitPricePiasters: 1,
            totalPiasters: 1,
          },
        }),
      () =>
        db.expense.create({
          data: {
            clinicId,
            category: "SALARY",
            amountPiasters: 1,
            spentOn: new Date("2026-09-21"),
            memberId: other.memberId,
            createdById: userId,
          },
        }),
      () =>
        db.clinicTask.create({
          data: {
            clinicId,
            title: "Test",
            assigneeMemberId: other.memberId,
            createdById: userId,
          },
        }),
      () =>
        db.appointment.update({
          where: { id: ours.appointmentId },
          data: { serviceId: other.serviceId },
        }),
    ];
    for (const write of mixed)
      await expect(write()).rejects.toMatchObject({ code: "P2003" });
  });

  it("reverses only a payment of the same invoice", async () => {
    const { id: invoiceId } = await createInvoice();
    const { id: anotherId } = await createInvoice();
    const { id: paymentId } = await pay(invoiceId);
    await expect(refund(anotherId, { paymentId })).rejects.toMatchObject({
      code: "P2003",
    });
    await refund(invoiceId, { paymentId });
  });
});

describe("running something twice", () => {
  it("stores a payment, webhook event and notification once (PAY-03, JOB-01)", async () => {
    const { id } = await createInvoice();
    const twice = [
      () => pay(id, { method: "PAYMOB", providerPaymentId: "same" }),
      () => pay(id, { idempotencyKey: "same" }),
      () =>
        db.webhookEvent.create({
          data: { provider: "PAYMOB", eventId: "same", type: "t", payload: {} },
        }),
      () =>
        db.notification.create({
          data: {
            userId,
            type: "APPOINTMENT",
            channel: "WHATSAPP",
            title: "Test",
            body: "Test",
            dedupeKey: "same",
          },
        }),
    ];
    for (const run of twice) {
      await run();
      await expect(run()).rejects.toMatchObject({ code: "P2002" });
    }
  });
});

describe("subscriptions", () => {
  it("has one active plan per clinic, next to old ones", async () => {
    const plan = await db.subscriptionPlan.create({
      data: {
        code: "basic",
        nameAr: "أساسي",
        nameEn: "Basic",
        priceMonthlyPiasters: 50_000,
      },
    });
    const subscribe = (status: "ACTIVE" | "EXPIRED") =>
      db.clinicSubscription.create({
        data: {
          clinicId: ours.clinicId,
          planId: plan.id,
          status,
          startsAt: new Date(),
        },
      });
    await subscribe("EXPIRED");
    await subscribe("EXPIRED");
    await subscribe("ACTIVE");
    await expect(subscribe("ACTIVE")).rejects.toMatchObject({ code: "P2002" });
  });
});
