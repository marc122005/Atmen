import * as Sentry from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";

import {
  type AuditMetadata,
  createNextAuditPartition,
  hashAuditEntry,
  writeAudit,
} from "./audit";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

setupTestDatabase();

const ENTRY: Parameters<typeof writeAudit>[0] = {
  actorUserId: "0199f3a0-0000-7000-8000-000000000001",
  actorRole: "DOCTOR",
  action: "RECORD_VIEWED",
  patientId: "0199f3a0-0000-7000-8000-000000000002",
  resourceType: "medical_record",
  resourceId: "0199f3a0-0000-7000-8000-000000000003",
  ip: "203.0.113.7",
  userAgent: "Test browser",
  metadata: { scopes: ["LABS"], allowed: true },
};

const write = (changes: Partial<typeof ENTRY> = {}) =>
  writeAudit({ ...ENTRY, ...changes });

const readAll = () => db.auditLog.findMany({ orderBy: { createdAt: "asc" } });

describe("writeAudit (AUDIT-02)", () => {
  it("saves every field", async () => {
    await write();
    const [saved, ...others] = await readAll();
    expect(others).toEqual([]);
    expect(saved).toMatchObject(ENTRY);
    expect(Math.abs(Date.now() - saved!.createdAt.getTime())).toBeLessThan(
      60_000,
    );
  });

  it("saves a failed login, where nobody is known", async () => {
    await writeAudit({
      actorUserId: null,
      actorRole: null,
      action: "LOGIN_FAILED",
      resourceType: "session",
      ip: null,
      userAgent: null,
    });
    expect(await readAll()).toMatchObject([
      { action: "LOGIN_FAILED", patientId: null, ip: null, metadata: {} },
    ]);
  });

  it.each([
    { diagnosis: "Diabetes" },
    { scopes: ["LABS"], note: "HbA1c 7.4" },
    { scopes: ["HbA1c 7.4"] },
    { allowed: "Diabetes" },
    { newRole: "Diabetes" },
    { durationDays: 1.5 },
  ])("refuses metadata that is not allowed: %j", async (metadata) => {
    await expect(
      write({ metadata: metadata as unknown as AuditMetadata }),
    ).rejects.toMatchObject({ name: "ZodError" });
    expect(await db.auditLog.count()).toBe(0);
  });

  it("is undone together with the action it describes (DATA-18)", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await writeAudit(ENTRY, tx);
        expect(await tx.auditLog.count()).toBe(1);
        throw new Error("undo");
      }),
    ).rejects.toThrow("undo");
    expect(await db.auditLog.count()).toBe(0);
  });
});

describe("hash chain (AUDIT-05)", () => {
  it("links entries written at the same moment in one line", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        // An IP and key order that Postgres writes differently.
        write({
          ip: index % 2 ? "2001:DB8:0:0::1" : null,
          metadata: { scopes: ["LABS", "ALLERGIES"], allowed: false },
        }),
      ),
    );
    const entries = await readAll();
    expect(entries).toHaveLength(20);
    expect(entries[0]!.prevHash).toBeNull();
    for (const [index, entry] of entries.entries()) {
      expect(entry.hash).toBe(hashAuditEntry(entry));
      if (index > 0) expect(entry.prevHash).toBe(entries[index - 1]!.hash);
    }
  });

  it("no longer matches when any field is changed", async () => {
    await write();
    const [entry] = await readAll();
    for (const change of [
      { actorUserId: null },
      { actorRole: "ADMIN" },
      { action: "RECORD_EXPORTED" },
      { patientId: null },
      { clinicId: entry!.patientId },
      { resourceType: "x" },
      { resourceId: null },
      { ip: null },
      { userAgent: null },
      { metadata: {} },
      { prevHash: "x" },
      { createdAt: new Date(0) },
    ] as const)
      expect(hashAuditEntry({ ...entry!, ...change })).not.toBe(entry!.hash);
  });
});

describe("createNextAuditPartition (JOB-04)", () => {
  afterEach(() => vi.clearAllMocks());

  const now = new Date();
  const nextMonths = [1, 2].map((n) => {
    const month = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1),
    );
    return `audit_logs_${month.toISOString().slice(0, 7).replace("-", "_")}`;
  });

  const existing = async () => {
    const rows = await db.$queryRaw<{ name: string }[]>`
      SELECT inhrelid::regclass::text AS name FROM pg_inherits
      WHERE inhparent = 'audit_logs'::regclass`;
    return rows.map((row) => row.name);
  };

  it("creates the tables of the next two months, and is safe to run again", async () => {
    for (const name of nextMonths)
      await db.$executeRawUnsafe(`DROP TABLE IF EXISTS ${name}`);
    await createNextAuditPartition();
    await createNextAuditPartition();
    expect(await existing()).toEqual(expect.arrayContaining(nextMonths));
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("reports entries in the fallback table, and still creates the tables", async () => {
    await db.auditLog.create({
      data: {
        action: "RECORD_VIEWED",
        resourceType: "medical_record",
        createdAt: new Date("2099-06-15T12:00:00Z"),
      },
    });
    await db.$executeRawUnsafe(`DROP TABLE IF EXISTS ${nextMonths[1]}`);
    await createNextAuditPartition();
    expect(await existing()).toEqual(expect.arrayContaining(nextMonths));
    expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(
      new Error("audit_logs_default is not empty"),
    );
  });
});
