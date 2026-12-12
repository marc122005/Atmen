import "server-only";

import { db } from "~/server/db";
import { logger } from "~/server/lib/logger";

/** True when the database answers a trivial query. Never exposes why it did not. */
export const isDatabaseHealthy = async (): Promise<boolean> => {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    logger.error({ err: error }, "database health check failed");
    return false;
  }
};
