import "dotenv/config";

import { readFileSync } from "node:fs";

import { Client } from "pg";

/**
 * Prepares the local (or CI) Postgres: the `prisma` user, the extensions, and two extra databases.
 * A real Supabase project is set up by hand with database.sql, never with this file.
 */
const ADMIN_URL =
  process.env.LOCAL_ADMIN_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const EXTRA_DATABASES = [
  "atmen_test",
  // `prisma migrate dev` replays migrations here. It is prepared in advance because
  // only a superuser may install pgvector, so a database Prisma creates itself would lack it.
  "atmen_shadow",
];

if (!["127.0.0.1", "localhost"].includes(new URL(ADMIN_URL).hostname)) {
  throw new Error("db:setup only runs on a local database");
}

const setupSql = readFileSync(new URL("database.sql", import.meta.url), "utf8");

async function run(database: string | null, statements: string[]) {
  const url = new URL(ADMIN_URL);
  if (database) url.pathname = `/${database}`;
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

async function createMissingDatabases() {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ datname: string }>(
      "SELECT datname FROM pg_database",
    );
    const existing = new Set(rows.map((row) => row.datname));
    for (const name of EXTRA_DATABASES) {
      if (!existing.has(name)) await client.query(`CREATE DATABASE ${name}`);
    }
  } finally {
    await client.end();
  }
}

await createMissingDatabases();
// Throwaway local data behind a known password, like the other Supabase local defaults.
await run(null, [setupSql, "ALTER ROLE prisma PASSWORD 'prisma'"]);
for (const name of EXTRA_DATABASES) await run(name, [setupSql]);
// Prisma empties this database before each use, which takes ownership.
await run(null, ["ALTER DATABASE atmen_shadow OWNER TO prisma"]);

process.stdout.write("Local databases are ready.\n");
