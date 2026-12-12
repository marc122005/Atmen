import { afterAll, beforeEach } from "vitest";

import { db } from "~/server/db";

/** Empties every table. Refuses to run outside a database named *_test. */
export async function resetDatabase() {
  const [target] = await db.$queryRaw<
    [{ database: string; tables: string | null }]
  >`
    SELECT
      current_database() AS database,
      -- %I quotes each name.
      string_agg(format('%I.%I', schemaname, tablename), ', ') AS tables
    FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;

  if (!target.database.endsWith("_test"))
    throw new Error("Refusing to empty a database that is not a test database");
  if (!target.tables) return;

  // TRUNCATE can't take parameters. The names come from Postgres itself, already quoted.
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${target.tables} RESTART IDENTITY CASCADE`,
  );
}

/**
 * Call once at the top of a *.integration.test.ts file: each test then starts with empty tables.
 * Data is really committed, not rolled back, so tests can check constraints between
 * two bookings made at the same moment (TEST-03).
 */
export function setupTestDatabase() {
  beforeEach(resetDatabase);
  afterAll(() => db.$disconnect());
}
