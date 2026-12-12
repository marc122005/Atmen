import { describe, expect, it } from "vitest";

import { db } from "~/server/db";

import { setupTestDatabase } from "./database";

setupTestDatabase();

type Names = { name: string }[];
const names = (rows: Names) => rows.map((row) => row.name);

/** Rules every table must follow, checked on the real schema so a new table can't forget one. */
describe("database conventions", () => {
  it("has tables to check", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT tablename AS name FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    expect(names(rows)).toEqual(
      expect.arrayContaining([
        "accounts",
        "allergies",
        "amendment_requests",
        "appointments",
        "areas",
        "audit_logs",
        "audit_logs_default",
        "availability_exceptions",
        "availability_rules",
        "break_glass_accesses",
        "clinic_branches",
        "clinic_invitations",
        "clinic_members",
        "clinic_patients",
        "clinical_notes",
        "clinics",
        "consents",
        "diagnoses",
        "doctor_reviews",
        "doctor_specialties",
        "doctors",
        "emergency_contacts",
        "emergency_profiles",
        "family_history_entries",
        "family_links",
        "files",
        "imaging_studies",
        "lab_reports",
        "lab_results",
        "medical_records",
        "medications",
        "passkeys",
        "patients",
        "prescription_items",
        "prescriptions",
        "record_files",
        "rooms",
        "sessions",
        "specialties",
        "two_factors",
        "users",
        "verification_requests",
        "verifications",
        "video_sessions",
      ]),
    );
  });

  it("uses snake_case for tables and columns (DATA-01)", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT table_name || '.' || column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name <> '_prisma_migrations'
        AND (table_name || column_name) !~ '^[a-z0-9_]+$'`;
    expect(names(rows)).toEqual([]);
  });

  it("stores ids as uuid (DATA-02)", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT table_name || '.' || column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name <> '_prisma_migrations'
        AND column_name = 'id' AND data_type <> 'uuid'`;
    expect(names(rows)).toEqual([]);
  });

  it("stores every time with its timezone, to the millisecond (DATA-03)", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT table_name || '.' || column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name <> '_prisma_migrations'
        AND data_type LIKE 'timestamp%'
        AND NOT (data_type = 'timestamp with time zone' AND datetime_precision = 3)`;
    expect(names(rows)).toEqual([]);
  });

  it("has created_at and updated_at on every table (DATA-07)", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT t.tablename AS name FROM pg_tables t
      WHERE t.schemaname = 'public' AND t.tablename <> '_prisma_migrations'
        -- Audit entries never change, so they have no updated_at.
        AND t.tablename NOT LIKE 'audit\\_logs%'
        AND (
          SELECT count(*) FROM information_schema.columns c
          WHERE c.table_schema = 'public' AND c.table_name = t.tablename
            AND c.column_name IN ('created_at', 'updated_at')
        ) < 2`;
    expect(names(rows)).toEqual([]);
  });

  it("has an index that starts with every foreign key (DATA-13)", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT c.conrelid::regclass || '.' || c.conname AS name
      FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT FROM pg_index i
          WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
        )`;
    expect(names(rows)).toEqual([]);
  });

  it("locks every table with row level security and no policies", async () => {
    const unlocked = await db.$queryRaw<Names>`
      SELECT tablename AS name FROM pg_tables
      WHERE schemaname = 'public' AND NOT rowsecurity`;
    expect(names(unlocked)).toEqual([]);

    const policies = await db.$queryRaw<Names>`
      SELECT policyname AS name FROM pg_policies WHERE schemaname = 'public'`;
    expect(names(policies)).toEqual([]);
  });

  it("gives no one but the owner access to a table", async () => {
    const rows = await db.$queryRaw<Names>`
      SELECT c.relname || ' -> ' || coalesce(r.rolname, 'everyone') AS name
      FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) acl
      LEFT JOIN pg_roles r ON r.oid = acl.grantee
      WHERE c.relnamespace = 'public'::regnamespace AND acl.grantee <> c.relowner`;
    expect(names(rows)).toEqual([]);
  });
});
