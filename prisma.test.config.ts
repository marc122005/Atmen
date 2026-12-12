import "dotenv/config";

import { defineConfig } from "prisma/config";

import { getTestDatabaseUrl } from "./prisma/test-database-url";

/** Same schema and migrations as prisma.config.ts, applied to the separate test database. */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: getTestDatabaseUrl() },
});
