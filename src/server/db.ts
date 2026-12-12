import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "~/env";
import { PrismaClient } from "../../generated/prisma/client";

const createPrismaClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
    log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

declare global {
  var prismaClient: ReturnType<typeof createPrismaClient> | undefined;
}

// Reuse one client across hot reloads in development.
export const db = globalThis.prismaClient ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalThis.prismaClient = db;
