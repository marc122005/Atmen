import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "~/env";
import { softDelete } from "~/server/lib/soft-delete";
import { PrismaClient } from "../../generated/prisma/client";

// node-postgres waits forever by default, which would hang requests when the database is down.
const CONNECTION_TIMEOUT_MS = 5_000;

const createPrismaClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    }),
    log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  }).$extends(softDelete);

declare global {
  var prismaClient: ReturnType<typeof createPrismaClient> | undefined;
}

// Reuse one client across hot reloads in development.
export const db = globalThis.prismaClient ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalThis.prismaClient = db;
