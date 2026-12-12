import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../generated/prisma/client";

/** A plain client: the app's own one (src/server/db.ts) is server-only and needs all of its settings. */
export const createSeedClient = (connectionString: string) =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
