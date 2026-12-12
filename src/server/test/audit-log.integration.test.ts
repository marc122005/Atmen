import { describe, expect, it } from "vitest";

import { db } from "~/server/db";

import { setupTestDatabase } from "./database";

setupTestDatabase();

const addEntry = (createdAt?: Date) =>
  db.auditLog.create({
    data: {
      action: "RECORD_VIEWED",
      resourceType: "medical_record",
      createdAt,
    },
  });

const partitionOf = async (id: string) => {
  const [row] = await db.$queryRaw<[{ name: string }]>`
    SELECT tableoid::regclass::text AS name FROM audit_logs WHERE id = ${id}::uuid`;
  return row.name;
};

const partitions = async () => {
  const rows = await db.$queryRaw<{ name: string }[]>`
    SELECT inhrelid::regclass::text AS name FROM pg_inherits
    WHERE inhparent = 'audit_logs'::regclass ORDER BY 1`;
  return rows.map((row) => row.name);
};

describe("audit log (AUDIT-03, AUDIT-04)", () => {
  it("stores an entry in the table of its month", async () => {
    const { id, createdAt } = await addEntry();
    const month = createdAt.toISOString().slice(0, 7).replace("-", "_");
    expect(await partitionOf(id)).toBe(`audit_logs_${month}`);
  });

  it("refuses changing, deleting and emptying it", async () => {
    await addEntry();
    const denied = /permission denied/;
    await expect(
      db.auditLog.updateMany({ data: { resourceType: "changed" } }),
    ).rejects.toThrow(denied);
    await expect(db.auditLog.deleteMany()).rejects.toThrow(denied);
    await expect(db.$executeRaw`TRUNCATE audit_logs`).rejects.toThrow(denied);
    expect(await db.auditLog.findMany()).toMatchObject([
      { resourceType: "medical_record" },
    ]);
  });

  it("refuses it on each month's own table too", async () => {
    const names = await partitions();
    // This month, the next two, and the fallback.
    expect(names.length).toBeGreaterThanOrEqual(4);
    for (const name of names)
      for (const sql of [
        `UPDATE ${name} SET resource_type = 'changed'`,
        `DELETE FROM ${name}`,
        `TRUNCATE ${name}`,
      ])
        await expect(db.$executeRawUnsafe(sql), sql).rejects.toThrow(
          /permission denied/,
        );
  });

  it.each([
    "UPDATE audit_logs SET resource_type = 'x'",
    "DELETE FROM audit_logs",
  ])("still refuses %s when the permission is given back", async (sql) => {
    await addEntry();
    // The error undoes the whole transaction, including the GRANT.
    await expect(
      db.$transaction([
        db.$executeRaw`GRANT UPDATE, DELETE ON audit_logs TO CURRENT_USER`,
        db.$executeRawUnsafe(sql),
      ]),
    ).rejects.toThrow(/insert-only/);
  });

  it("keeps entries of a month that has no table yet", async () => {
    const { id } = await addEntry(new Date("2099-06-15T12:00:00Z"));
    expect(await partitionOf(id)).toBe("audit_logs_default");
  });

  it("creates a locked table for a month, and is safe to run again", async () => {
    const create = () =>
      db.$executeRaw`SELECT create_audit_log_partition('2098-12-20'::date)`;
    const name = "audit_logs_2098_12";
    try {
      await create();
      await create();
      const first = await addEntry(new Date("2098-12-01T00:00:00Z"));
      const last = await addEntry(new Date("2098-12-31T23:59:59.999Z"));
      const next = await addEntry(new Date("2099-01-01T00:00:00Z"));
      expect(await partitionOf(first.id)).toBe(name);
      expect(await partitionOf(last.id)).toBe(name);
      expect(await partitionOf(next.id)).toBe("audit_logs_default");

      await expect(db.$executeRaw`TRUNCATE audit_logs_2098_12`).rejects.toThrow(
        /permission denied/,
      );
      const [row] = await db.$queryRaw<[{ locked: boolean }]>`
        SELECT rowsecurity AS locked FROM pg_tables WHERE tablename = ${name}`;
      expect(row.locked).toBe(true);
    } finally {
      await db.$executeRaw`DROP TABLE IF EXISTS audit_logs_2098_12`;
    }
  });
});
