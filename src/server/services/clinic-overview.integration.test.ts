import { beforeEach, describe, expect, it } from "vitest";

import { addDays, fromCairoLocal, toCairo, weekdayOf } from "~/lib/time";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { getClinicDay } from "~/server/services/clinic-calendar";
import { getClinicOverview } from "~/server/services/clinic-overview";
import { setClinicVisitStep } from "~/server/services/visits";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor } from "~/server/test/people";

setupTestDatabase();

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let today: string;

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

beforeEach(async () => {
  today = toCairo(new Date()).date;
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  doctor = await createTestDoctor("doctor");
  await db.clinicMember.create({
    data: {
      clinicId: a.clinicId,
      userId: doctor.userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
});

const addVisit = (startsAt: Date, status: "CONFIRMED" | "COMPLETED") =>
  db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      clinicPatientId: a.clinicPatientId,
      clinicId: a.clinicId,
      branchId: a.branchId,
      bookedById: a.ownerId,
      visitType: "IN_CLINIC",
      source: "CLINIC_DESK",
      status,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 15 * 60_000),
    },
  });
const pay = (clinic: Clinic, amountPiasters: number, paidAt: Date) =>
  db.payment.create({
    data: {
      clinicId: clinic.clinicId,
      invoiceId: clinic.invoiceId,
      method: "CASH",
      status: "SUCCEEDED",
      amountPiasters,
      paidAt,
    },
  });
const getOverview = (clinic = a) =>
  getClinicOverview(contextOf(clinic), { branchId: clinic.branchId });

describe("the overview", () => {
  it("counts the week, the doctors and the income of one branch", async () => {
    await addVisit(fromCairoLocal(today, "00:00"), "COMPLETED");
    await addVisit(fromCairoLocal(today, "23:30"), "CONFIRMED");
    await addVisit(fromCairoLocal(addDays(today, -7), "10:00"), "COMPLETED");
    await db.availabilityRule.create({
      data: {
        doctorId: doctor.doctorId,
        clinicId: a.clinicId,
        branchId: a.branchId,
        weekday: weekdayOf(today),
        startTime: new Date("1970-01-01T09:00:00Z"),
        endTime: new Date("1970-01-01T12:00:00Z"),
        slotMinutes: 30,
        visitType: "IN_CLINIC",
        validFrom: new Date("2026-01-01"),
      },
    });
    const now = new Date();
    await pay(a, 30_000, now);
    await pay(a, 20_000, fromCairoLocal(addDays(today, -7), "00:00"));
    await pay(b, 99_000, now);
    await db.refund.create({
      data: {
        clinicId: a.clinicId,
        invoiceId: a.invoiceId,
        amountPiasters: 5_000,
        reason: "test",
        status: "SUCCEEDED",
        createdById: a.ownerId,
      },
    });

    const overview = await getOverview();
    expect(overview).toMatchObject({
      income: 25_000,
      incomeChange: 25,
      doctorCount: 1,
      onShift: [
        {
          doctorId: doctor.doctorId,
          startsAt: fromCairoLocal(today, "09:00"),
        },
      ],
      openHours: null,
      isClosed: false,
    });
    expect(overview.week).toHaveLength(7);
    expect(overview.week.find(({ date }) => date === today)?.count).toBe(2);
    expect(overview.week.reduce((sum, { count }) => sum + count, 0)).toBe(2);
    expect(await getOverview(b)).toMatchObject({
      income: 99_000,
      incomeChange: null,
      doctorCount: 0,
    });
    // Open on another day of the week only.
    await db.clinicBranch.update({
      where: { id: b.branchId },
      data: {
        workingHours: [
          {
            weekday: (weekdayOf(today) + 1) % 7,
            startTime: "09:00",
            endTime: "21:00",
          },
        ],
      },
    });
    expect(await getOverview(b)).toMatchObject({
      openHours: null,
      isClosed: true,
    });
    await expect(
      getClinicOverview(contextOf(b), { branchId: a.branchId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("the waiting room", () => {
  it("shows who arrived, and follows them until they are done", async () => {
    const { id } = await addVisit(fromCairoLocal(today, "23:30"), "CONFIRMED");
    const getVisit = async () => {
      const [column] = await getClinicDay(contextOf(a), {
        branchId: a.branchId,
        date: today,
      });
      return column!.visits[0]!;
    };
    const step = async (
      status: "CHECKED_IN" | "IN_PROGRESS" | "COMPLETED",
      clinic = a,
    ) =>
      setClinicVisitStep(contextOf(clinic), {
        appointmentId: id,
        version: (await getVisit()).version,
        status,
      });
    await expect(step("CHECKED_IN", b)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await step("CHECKED_IN");
    const arrived = await getVisit();
    expect(arrived.status).toBe("CHECKED_IN");
    expect(arrived.checkedInAt).toBeInstanceOf(Date);
    await step("IN_PROGRESS");
    await step("COMPLETED");
    expect((await getVisit()).status).toBe("COMPLETED");
  });
});
