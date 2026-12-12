import "server-only";

import * as Sentry from "@sentry/nextjs";
import type { TRPCError } from "@trpc/server";

import { logger } from "~/server/lib/logger";

/**
 * Logs every failed procedure, and sends only real bugs to Sentry.
 * A wrong input or an expired session is normal use, not a bug. The input itself is never logged (PRIV-04).
 */
export function reportTRPCError(error: TRPCError, path = "unknown") {
  if (error.code !== "INTERNAL_SERVER_ERROR") {
    logger.warn({ path, code: error.code }, "procedure rejected");
    return;
  }

  // tRPC wraps the original error, which is the one that shows where the bug is.
  const original = error.cause ?? error;
  logger.error({ path, err: original }, "procedure failed");
  Sentry.captureException(original, {
    tags: { trpc_path: path, trpc_code: error.code },
  });
}
