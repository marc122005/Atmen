import "dotenv/config";

import { defineConfig } from "prisma/config";

const url = process.env.TEST_DATABASE_URL;

// Tests wipe data, so refuse to point them at anything but a database named *_test.
if (!url || !new URL(url).pathname.endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must point to a database ending in _test");
}

/** Same schema and migrations as prisma.config.ts, applied to the separate test database. */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
