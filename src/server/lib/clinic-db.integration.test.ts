import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { writeAudit } from "~/server/lib/audit";
import { setupTestDatabase } from "~/server/test/database";
import { createTestClinic } from "~/server/test/clinics";
import { Prisma } from "../../../generated/prisma/client";
import {
  CLINIC_MODELS,
  createClinicDb,
  limitToClinic,
  PERSONAL_MODELS,
} from "./clinic-db";

setupTestDatabase();

type TestClinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: TestClinic;
let b: TestClinic;
let clinicDb: ReturnType<typeof createClinicDb>;

beforeEach(async () => {
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  clinicDb = createClinicDb(a.clinicId);
});

const refused = /clinicDb refused/;

describe("reading", () => {
  it("only finds this clinic's rows, whatever the query asks", async () => {
    const where = { OR: [{ id: a.taskId }, { id: b.taskId }] };
    expect(await clinicDb.clinicTask.findMany({ where })).toMatchObject([
      { id: a.taskId },
    ]);
    expect(await clinicDb.clinicTask.count()).toBe(1);
    expect(
      await clinicDb.clinicTask.findMany({ where: { clinicId: b.clinicId } }),
    ).toEqual([]);
    expect(
      await clinicDb.clinicTask.findUnique({ where: { id: b.taskId } }),
    ).toBeNull();
    expect(
      await clinicDb.clinicTask.groupBy({ by: ["clinicId"], _count: true }),
    ).toEqual([{ clinicId: a.clinicId, _count: 1 }]);
    expect(await clinicDb.clinic.findMany()).toMatchObject([
      { id: a.clinicId },
    ]);
  });

  it("loads what belongs to a row", async () => {
    const [branch] = await clinicDb.clinicBranch.findMany({
      include: { tasks: true, clinic: true },
    });
    expect(branch).toMatchObject({
      tasks: [{ id: a.taskId }],
      clinic: { id: a.clinicId },
    });
    const [member] = await clinicDb.clinicMember.findMany({
      include: { user: { select: { name: true } } },
    });
    expect(member?.user.name).toBe("Owner a");
  });

  it("never leaves the clinic through a person", async () => {
    const queries = [
      // Every clinic this member works in.
      () =>
        clinicDb.clinicMember.findMany({
          include: { user: { include: { clinicMemberships: true } } },
        }),
      () =>
        clinicDb.clinicPatient.findMany({
          select: { patient: { select: { appointments: true } } },
        }),
      () =>
        clinicDb.clinicPatient.findMany({
          select: {
            patient: { select: { _count: { select: { appointments: true } } } },
          },
        }),
      // Says who has a medical record, without showing it.
      () =>
        clinicDb.clinicPatient.findMany({
          where: {
            NOT: [{ patient: { medicalRecords: { some: {} } } }],
          },
        }),
      () =>
        clinicDb.clinicPatient.findMany({
          orderBy: { patient: { consents: { _count: "desc" } } },
        }),
      () => clinicDb.clinic.findMany({ include: { medicalRecords: true } }),
      () => clinicDb.clinicMember.findFirst().user().clinicMemberships(),
    ];
    for (const query of queries)
      await expect((async () => query())()).rejects.toThrow(refused);
  });

  it("refuses tables that are not the clinic's", async () => {
    await expect(clinicDb.medicalRecord.findMany()).rejects.toThrow(refused);
    await expect(clinicDb.patient.findMany()).rejects.toThrow(refused);
    await expect(clinicDb.auditLog.findMany()).rejects.toThrow(refused);
  });
});

describe("writing", () => {
  const isUntouched = async () =>
    expect(
      await db.clinicTask.findUnique({ where: { id: b.taskId } }),
    ).toMatchObject({ title: "Task b", clinicId: b.clinicId });

  it("never changes or deletes another clinic's row", async () => {
    const where = { id: b.taskId };
    const data = { title: "Changed" };
    await expect(
      clinicDb.clinicTask.update({ where, data }),
    ).rejects.toMatchObject({ code: "P2025" });
    await expect(clinicDb.clinicTask.delete({ where })).rejects.toMatchObject({
      code: "P2025",
    });
    await clinicDb.clinicTask.updateMany({ where, data });
    await clinicDb.clinicTask.deleteMany({ where });
    await isUntouched();

    await clinicDb.clinicTask.updateMany({ data });
    await clinicDb.clinicTask.deleteMany();
    await isUntouched();
    expect(await clinicDb.clinicTask.count()).toBe(0);
  });

  it("covers deletes that only hide a row", async () => {
    const where = { id: b.invoiceId };
    await expect(clinicDb.invoice.delete({ where })).rejects.toMatchObject({
      code: "P2025",
    });
    await clinicDb.invoice.deleteMany();
    expect(await db.invoice.findMany()).toMatchObject([{ id: b.invoiceId }]);
  });

  it("never writes to another clinic", async () => {
    const task = { createdById: a.ownerId, title: "New" };
    const clinicId = b.clinicId;
    const writes = [
      () => clinicDb.clinicTask.create({ data: { ...task, clinicId } }),
      () => clinicDb.clinicTask.createMany({ data: [{ ...task, clinicId }] }),
      () =>
        clinicDb.clinicTask.update({
          where: { id: a.taskId },
          data: { clinicId },
        }),
      // These would pull that clinic's rows in here, or push this one there.
      () =>
        clinicDb.clinicTask.update({
          where: { id: a.taskId },
          data: { branch: { connect: { id: b.branchId } } },
        }),
      () =>
        clinicDb.clinicBranch.update({
          where: { id: a.branchId },
          data: { tasks: { connect: { id: b.taskId } } },
        }),
      () => clinicDb.clinicMember.updateMany({ data: { clinicId } }),
      // Writing through a person, such as making yourself an admin.
      () =>
        clinicDb.clinicMember.update({
          where: { id: a.memberId },
          data: { user: { update: { role: "ADMIN" } } },
        }),
    ];
    for (const write of writes)
      await expect((async () => write())()).rejects.toThrow(refused);
    // The database checks plain ids.
    await expect(
      clinicDb.clinicTask.update({
        where: { id: a.taskId },
        data: { branchId: b.branchId },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await isUntouched();
  });

  it("creates rows in this clinic, also inside others", async () => {
    const { clinicId } = a;
    const invoice = await clinicDb.invoice.create({
      data: {
        clinicId,
        branchId: a.branchId,
        clinicPatientId: a.clinicPatientId,
        number: "A-2",
        createdById: a.ownerId,
        subtotalPiasters: 100,
        totalPiasters: 100,
        items: {
          create: {
            description: "Test",
            quantity: 1,
            unitPricePiasters: 100,
            totalPiasters: 100,
          },
        },
      },
      include: { items: true },
    });
    expect(invoice).toMatchObject({ clinicId, items: [{ clinicId }] });
  });

  it("can't take over another clinic's row with upsert", async () => {
    await expect(
      clinicDb.clinicTask.upsert({
        where: { id: b.taskId },
        create: {
          id: b.taskId,
          clinicId: a.clinicId,
          createdById: a.ownerId,
          title: "New",
        },
        update: { title: "Changed" },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    await isUntouched();
  });

  it("stays in the clinic inside a transaction, with an audit entry", async () => {
    const count = await clinicDb.$transaction(async (tx) => {
      const { count } = await tx.clinicTask.updateMany({
        data: { title: "Changed" },
      });
      await writeAudit(
        {
          action: "ROLE_CHANGED",
          actorUserId: a.ownerId,
          actorRole: "CLINIC_OWNER",
          resourceType: "user",
          ip: null,
          userAgent: null,
        },
        tx,
      );
      return count;
    });
    expect(count).toBe(1);
    expect(await db.auditLog.count()).toBe(1);
    await isUntouched();
  });

  it("never creates or deletes a clinic", () => {
    for (const operation of ["create", "upsert", "delete", "deleteMany"])
      expect(() => limitToClinic(a.clinicId, "Clinic", operation)).toThrow(
        refused,
      );
  });
});

it("has decided about every table with a clinicId", () => {
  const withClinicId = Object.values(Prisma.ModelName).filter(
    (model) =>
      "clinicId" in
      (Prisma as unknown as Record<string, object>)[`${model}ScalarFieldEnum`]!,
  );
  expect(new Set([...withClinicId, "Clinic"])).toEqual(
    new Set([...CLINIC_MODELS, ...PERSONAL_MODELS]),
  );
});

it("links clinic tables by the clinic's id, so relations can't leave it", async () => {
  const links = await db.$queryRaw<{ link: string }[]>`
    SELECT conrelid::regclass || ' -> ' || confrelid::regclass AS link
    FROM pg_constraint c
    WHERE contype = 'f' AND confrelid <> 'clinics'::regclass
      AND EXISTS (SELECT FROM pg_attribute
        WHERE attrelid = conrelid AND attname = 'clinic_id')
      AND EXISTS (SELECT FROM pg_attribute
        WHERE attrelid = confrelid AND attname = 'clinic_id')
      AND NOT EXISTS (SELECT FROM pg_attribute
        WHERE attrelid = conrelid AND attnum = ANY (conkey) AND attname = 'clinic_id')
      AND confrelid::regclass::text NOT IN ('medical_records', 'files')
      AND conrelid::regclass::text <> 'medical_records'
    ORDER BY link`;
  // Linked by a branch and by an invoice, which are linked by the clinic's id themselves.
  expect(links.map(({ link }) => link)).toEqual([
    "appointments -> rooms",
    "clinic_members -> rooms",
    "refunds -> payments",
  ]);
});
