import { describe, expect, it } from "vitest";

import { db } from "~/server/db";
import type { Prisma } from "../../../generated/prisma/client";
import { AppointmentStatus } from "../../../generated/prisma/enums";

import { setupTestDatabase } from "./database";

setupTestDatabase();

let nextNumber = 0;
/** A different value each time, for unique columns such as emails. */
const unique = (prefix: string) => `${prefix}-${++nextNumber}`;

const createUser = () =>
  db.user.create({
    data: {
      name: "Test",
      email: `${unique("user")}@example.test`,
      role: "PATIENT",
    },
  });

const createDoctor = async () =>
  db.doctor.create({
    data: {
      userId: (await createUser()).id,
      licenseNumber: unique("LICENSE"),
    },
  });

const createPatient = async () =>
  db.patient.create({
    data: {
      mrn: unique("MRN"),
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById: (await createUser()).id,
    },
  });

/** A clinic with one branch, one room and one patient it registered itself. */
const createClinic = async () => {
  const owner = await createUser();
  const clinic = await db.clinic.create({
    data: {
      ownerUserId: owner.id,
      nameAr: "عيادة",
      nameEn: "Clinic",
      licenseNumber: unique("CLINIC"),
    },
  });
  const area = await db.area.create({
    data: {
      governorate: "CAIRO",
      slug: unique("area"),
      nameAr: "منطقة",
      nameEn: "Area",
    },
  });
  const clinicId = clinic.id;
  const branch = await db.clinicBranch.create({
    data: { clinicId, areaId: area.id, name: "Main", addressLine: "1 Test St" },
  });
  const room = await db.room.create({
    data: { clinicId, branchId: branch.id, name: "Room 1" },
  });
  const clinicPatient = await db.clinicPatient.create({
    data: { clinicId, fullName: "Walk-in", createdById: owner.id },
  });
  return {
    clinicId,
    ownerId: owner.id,
    areaId: area.id,
    branchId: branch.id,
    roomId: room.id,
    clinicPatientId: clinicPatient.id,
  };
};

const at = (time: string) => new Date(`2026-09-21T${time}:00Z`);

/** Returns a function that books `doctorId` for one patient. */
const createBooker = async (doctorId: string) => {
  const patient = await createPatient();
  return (
    from: string,
    to: string,
    data: Partial<Prisma.AppointmentUncheckedCreateInput> = {},
  ) =>
    db.appointment.create({
      data: {
        doctorId,
        patientId: patient.id,
        bookedById: patient.createdById,
        visitType: "TELEHEALTH",
        source: "PATIENT_APP",
        startsAt: at(from),
        endsAt: at(to),
        ...data,
      },
    });
};

const OVERLAP = /no_overlapping_appointments/;

describe("double booking (TIME-01)", () => {
  it("lets only one of two overlapping bookings made at the same moment through", async () => {
    const doctor = await createDoctor();
    const first = await createBooker(doctor.id);
    const second = await createBooker(doctor.id);

    // Many rounds, because who arrives first differs each time.
    for (let round = 0; round < 30; round++) {
      const results = await Promise.allSettled([
        first("10:00", "10:30"),
        second("10:15", "10:45"),
      ]);

      const refused = results.filter((result) => result.status === "rejected");
      expect(refused).toHaveLength(1);
      // Two inserts can also end up waiting for each other. Postgres then stops one as a deadlock.
      expect(String(refused[0]?.reason)).toMatch(
        /no_overlapping_appointments|deadlock/i,
      );
      expect(await db.appointment.count()).toBe(1);
      await db.appointment.deleteMany();
    }
  });

  it.each([
    ["the same time", "10:00", "10:30"],
    ["a start inside the other visit", "10:29", "11:00"],
    ["an end inside the other visit", "09:30", "10:01"],
    ["a visit inside the other one", "10:10", "10:20"],
    ["a visit around the other one", "09:00", "11:00"],
  ])("refuses %s", async (_, from, to) => {
    const book = await createBooker((await createDoctor()).id);
    await book("10:00", "10:30");
    await expect(book(from, to)).rejects.toThrow(OVERLAP);
  });

  it("allows visits back to back, and other doctors at the same time", async () => {
    const book = await createBooker((await createDoctor()).id);
    await book("10:00", "10:30");
    await book("10:30", "11:00");
    await book("09:30", "10:00");

    const bookOther = await createBooker((await createDoctor()).id);
    await bookOther("10:00", "10:30");
    expect(await db.appointment.count()).toBe(4);
  });

  // Every status is listed, so a new one fails to compile until someone decides (decisions.md #3).
  const HOLDS_TIME: Record<AppointmentStatus, boolean> = {
    REQUESTED: true,
    CONFIRMED: true,
    CHECKED_IN: true,
    IN_PROGRESS: true,
    COMPLETED: false,
    CANCELLED: false,
    DECLINED: false,
    NO_SHOW: false,
  };

  it.each(Object.values(AppointmentStatus))(
    "knows whether %s holds the time (TIME-03)",
    async (status) => {
      const book = await createBooker((await createDoctor()).id);
      await book("10:00", "10:30", { status });
      const again = book("10:00", "10:30");
      if (HOLDS_TIME[status]) await expect(again).rejects.toThrow(OVERLAP);
      else await expect(again).resolves.toMatchObject({ status: "REQUESTED" });
    },
  );

  it("frees the time when a booking is cancelled or deleted, and takes it back if restored", async () => {
    const book = await createBooker((await createDoctor()).id);
    const cancelled = await book("10:00", "10:30");
    await db.appointment.update({
      where: { id: cancelled.id },
      data: { status: "CANCELLED" },
    });

    const deleted = await book("10:00", "10:30");
    await db.appointment.update({
      where: { id: deleted.id },
      data: { deletedAt: at("09:00") },
    });

    await book("10:00", "10:30");
    await expect(
      db.appointment.update({
        where: { id: cancelled.id },
        data: { status: "CONFIRMED" },
      }),
    ).rejects.toThrow(OVERLAP);
  });

  it("refuses moving a visit onto another one", async () => {
    const book = await createBooker((await createDoctor()).id);
    await book("10:00", "10:30");
    const later = await book("11:00", "11:30");
    await expect(
      db.appointment.update({
        where: { id: later.id },
        data: { startsAt: at("10:15"), endsAt: at("10:45") },
      }),
    ).rejects.toThrow(OVERLAP);
  });
});

describe("appointments", () => {
  it("needs a patient, a real time range and no negative fee", async () => {
    const book = await createBooker((await createDoctor()).id);
    await expect(book("10:00", "10:30", { patientId: null })).rejects.toThrow(
      /appointments_has_patient/,
    );
    await expect(book("10:00", "10:00")).rejects.toThrow(
      /appointments_valid_range/,
    );
    await expect(book("10:00", "10:30", { feePiasters: -1 })).rejects.toThrow(
      /appointments_fee_not_negative/,
    );
  });

  it("books someone only the clinic knows", async () => {
    const { clinicId, branchId, roomId, clinicPatientId } =
      await createClinic();
    const book = await createBooker((await createDoctor()).id);
    await expect(
      book("10:00", "10:30", {
        patientId: null,
        clinicPatientId,
        clinicId,
        branchId,
        roomId,
      }),
    ).resolves.toMatchObject({ clinicPatientId, roomId });
  });

  it("never mixes two clinics", async () => {
    const ours = await createClinic();
    const other = await createClinic();
    const book = await createBooker((await createDoctor()).id);
    const { clinicId, branchId } = ours;

    for (const data of [
      { clinicId, clinicPatientId: other.clinicPatientId },
      { clinicId, branchId: other.branchId },
      { clinicId, branchId, roomId: other.roomId },
    ])
      await expect(book("10:00", "10:30", data)).rejects.toMatchObject({
        code: "P2003",
      });
  });

  it("doesn't accept a clinic's patient, branch or room without saying whose it is", async () => {
    const { clinicId, branchId, roomId, clinicPatientId } =
      await createClinic();
    const book = await createBooker((await createDoctor()).id);
    await expect(book("10:00", "10:30", { clinicPatientId })).rejects.toThrow(
      /appointments_clinic_patient_needs_clinic/,
    );
    await expect(book("10:00", "10:30", { branchId })).rejects.toThrow(
      /appointments_branch_needs_clinic/,
    );
    await expect(book("10:00", "10:30", { clinicId, roomId })).rejects.toThrow(
      /appointments_room_needs_branch/,
    );
  });

  it("keeps one booking per idempotency key", async () => {
    const book = await createBooker((await createDoctor()).id);
    await book("10:00", "10:30", { idempotencyKey: "same" });
    await expect(
      book("12:00", "12:30", { idempotencyKey: "same" }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("takes one review of 1 to 5 stars", async () => {
    const book = await createBooker((await createDoctor()).id);
    const { id, doctorId, patientId } = await book("10:00", "10:30");
    const review = (rating: number) =>
      db.doctorReview.create({
        data: { appointmentId: id, doctorId, patientId: patientId!, rating },
      });

    await expect(review(0)).rejects.toThrow(/doctor_reviews_rating/);
    await expect(review(6)).rejects.toThrow(/doctor_reviews_rating/);
    await review(5);
    await expect(review(4)).rejects.toMatchObject({ code: "P2002" });
  });
});

describe("availability", () => {
  const clock = (time: string) => new Date(`1970-01-01T${time}:00Z`);

  const createRuleMaker = async () => {
    const doctor = await createDoctor();
    return (data: object) =>
      db.availabilityRule.create({
        data: {
          doctorId: doctor.id,
          visitType: "TELEHEALTH",
          weekday: 1,
          startTime: clock("17:00"),
          endTime: clock("21:00"),
          slotMinutes: 30,
          validFrom: new Date("2026-01-01"),
          ...data,
        },
      });
  };

  it("stores the local clock time with its time zone (TIME-07)", async () => {
    const createRule = await createRuleMaker();
    const { id } = await createRule({});
    const [row] = await db.$queryRaw<[object]>`
      SELECT start_time::text AS start, end_time::text AS end, timezone
      FROM availability_rules WHERE id = ${id}::uuid`;
    expect(row).toEqual({
      start: "17:00:00",
      end: "21:00:00",
      timezone: "Africa/Cairo",
    });
  });

  it("can end at midnight", async () => {
    const createRule = await createRuleMaker();
    const rule = await createRule({ endTime: clock("00:00") });
    expect(rule.endTime).toEqual(clock("00:00"));
  });

  it("refuses hours that make no sense", async () => {
    const { clinicId, branchId } = await createClinic();
    const createRule = await createRuleMaker();
    for (const [data, constraint] of [
      [{ weekday: 7 }, /availability_rules_weekday/],
      [{ weekday: -1 }, /availability_rules_weekday/],
      [{ endTime: clock("17:00") }, /availability_rules_valid_hours/],
      [{ endTime: clock("01:00") }, /availability_rules_valid_hours/],
      [{ slotMinutes: 0 }, /availability_rules_valid_slot/],
      [{ bufferMinutes: -5 }, /availability_rules_valid_slot/],
      [{ validTo: new Date("2025-12-31") }, /availability_rules_valid_dates/],
      [
        { visitType: "IN_CLINIC", clinicId },
        /availability_rules_in_clinic_needs_branch/,
      ],
      [
        { visitType: "IN_CLINIC", branchId },
        /availability_rules_branch_needs_clinic/,
      ],
    ] as const)
      await expect(createRule(data)).rejects.toThrow(constraint);
  });

  it("refuses an exception that ends before it starts", async () => {
    const doctor = await createDoctor();
    await expect(
      db.availabilityException.create({
        data: {
          doctorId: doctor.id,
          type: "TIME_OFF",
          startsAt: at("12:00"),
          endsAt: at("11:00"),
        },
      }),
    ).rejects.toThrow(/availability_exceptions_valid_range/);
  });
});

describe("clinics", () => {
  it("has at most one main branch", async () => {
    const { clinicId, areaId } = await createClinic();
    const addMain = (clinic: string) =>
      db.clinicBranch.create({
        data: {
          clinicId: clinic,
          areaId,
          name: "Main",
          addressLine: "2 Test St",
          isMain: true,
        },
      });
    await addMain(clinicId);
    await expect(addMain(clinicId)).rejects.toMatchObject({ code: "P2002" });
    await addMain((await createClinic()).clinicId);
  });

  it("links an Atmen patient once, and any number of people without a file", async () => {
    const { clinicId, ownerId } = await createClinic();
    const patient = await createPatient();
    const register = (data: object = {}) =>
      db.clinicPatient.create({
        data: { clinicId, fullName: "Test", createdById: ownerId, ...data },
      });

    await register();
    await register();
    await register({ patientId: patient.id, linkStatus: "ACTIVE" });
    await expect(register({ patientId: patient.id })).rejects.toMatchObject({
      code: "P2002",
    });
    await expect(register({ linkStatus: "ACTIVE" })).rejects.toThrow(
      /clinic_patients_link_needs_patient/,
    );
  });

  it("keeps rooms, members and working hours inside their own clinic", async () => {
    const { clinicId, ownerId } = await createClinic();
    const { branchId } = await createClinic();
    const doctor = await createDoctor();

    const mixed = [
      () => db.room.create({ data: { clinicId, branchId, name: "Room 2" } }),
      () =>
        db.clinicMember.create({
          data: {
            clinicId,
            userId: ownerId,
            memberRole: "OWNER",
            defaultBranchId: branchId,
          },
        }),
      () =>
        db.availabilityRule.create({
          data: {
            doctorId: doctor.id,
            clinicId,
            branchId,
            visitType: "IN_CLINIC",
            weekday: 1,
            startTime: new Date("1970-01-01T17:00:00Z"),
            endTime: new Date("1970-01-01T21:00:00Z"),
            slotMinutes: 30,
            validFrom: new Date("2026-01-01"),
          },
        }),
    ];
    for (const create of mixed)
      await expect(create()).rejects.toMatchObject({ code: "P2003" });
  });

  it("refuses a negative salary", async () => {
    const { clinicId, ownerId } = await createClinic();
    await expect(
      db.clinicMember.create({
        data: {
          clinicId,
          userId: ownerId,
          memberRole: "OWNER",
          salaryPiasters: -1,
        },
      }),
    ).rejects.toThrow(/clinic_members_salary_not_negative/);
  });
});
