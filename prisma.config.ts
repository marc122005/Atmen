import "dotenv/config";

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed/index.ts",
  },
  datasource: {
    // Migrations need a session, so they use DIRECT_URL and not the transaction pooler.
    // Read directly (not with env()) so `prisma generate` works without a database.
    url: process.env.DIRECT_URL ?? "",
    // Only `prisma migrate dev` uses this, and it only runs locally (DATA-09).
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
