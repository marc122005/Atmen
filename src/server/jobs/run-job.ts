import "server-only";

import { setTimeout as wait } from "node:timers/promises";

import * as Sentry from "@sentry/nextjs";

import { logger } from "~/server/lib/logger";

import { type JobName, JOBS } from "./jobs";

/** Vercel doesn't try a failed job again, so it happens here, each time after a longer wait (JOB-07). */
const WAITS_MS = [1_000, 5_000, 20_000];

/** False when every try failed. Only then is Sentry told. */
export async function runJob(job: JobName, waits = WAITS_MS) {
  for (let attempt = 1; ; attempt++) {
    try {
      await JOBS[job]();
      logger.info({ job, attempt }, "job finished");
      return true;
    } catch (error) {
      logger.error({ job, attempt, err: error }, "job failed");
      const delay = waits[attempt - 1];
      if (delay === undefined) {
        Sentry.captureException(error);
        return false;
      }
      await wait(delay);
    }
  }
}
