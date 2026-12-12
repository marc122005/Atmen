import "server-only";

import { db } from "~/server/db";

/** True when the database answers a trivial query. Never exposes why it did not. */
export const isDatabaseHealthy = async (): Promise<boolean> => {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
};
