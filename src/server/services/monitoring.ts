import "server-only";

import * as Sentry from "@sentry/nextjs";
import { z } from "zod";

import { env } from "~/env";
import { daysAfter } from "~/lib/time";
import { logger } from "~/server/lib/logger";

/**
 * What our monitoring says about the platform (OPS-03). Each answer is null when that service isn't set up,
 * and "failed" when it didn't answer: an overview with a gap is better than none.
 */

const TIMEOUT_MS = 5_000;
const UPTIME_DAYS = 30;

async function ask<T>(url: URL, token: string, schema: z.ZodType<T>) {
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Answered ${response.status}`);
    return schema.parse(await response.json());
  } catch (error) {
    // The address is enough to know which one. It has no secrets.
    logger.error({ err: error, host: url.host }, "monitoring didn't answer");
    Sentry.captureException(error);
    return "failed" as const;
  }
}

const uptimeSchema = z.object({ uptime: z.number() });
const speedSchema = z.object({
  summary: z.object({ avg: z.number().nullable() }),
});

/** From UptimeRobot, which calls /api/health every 5 minutes (OPS-01). */
export async function getUptime() {
  const { UPTIMEROBOT_API_KEY: key, UPTIMEROBOT_MONITOR_ID: monitor } = env;
  if (!key || !monitor) return null;
  const monitorUrl = `https://api.uptimerobot.com/v3/monitors/${monitor}/stats`;
  const uptimeUrl = new URL(`${monitorUrl}/uptime`);
  uptimeUrl.searchParams.set(
    "from",
    daysAfter(new Date(), -UPTIME_DAYS).toISOString(),
  );
  const [uptime, speed] = await Promise.all([
    ask(uptimeUrl, key, uptimeSchema),
    ask(new URL(`${monitorUrl}/response-time`), key, speedSchema),
  ]);
  if (uptime === "failed") return uptime;
  return {
    percentage: uptime.uptime,
    averageMs:
      speed === "failed" || speed.summary.avg === null
        ? null
        : Math.round(speed.summary.avg),
  };
}

const errorsSchema = z.object({
  groups: z.array(z.object({ totals: z.record(z.string(), z.number()) })),
});

/** How many errors Sentry got in the last 24 hours. */
export async function getErrorCount() {
  const { SENTRY_API_TOKEN: token, SENTRY_ORG: organization } = env;
  if (!token || !organization) return null;
  const url = new URL(
    `https://sentry.io/api/0/organizations/${organization}/stats_v2/`,
  );
  const field = "sum(quantity)";
  url.search = new URLSearchParams({
    field,
    groupBy: "outcome",
    category: "error",
    outcome: "accepted",
    statsPeriod: "24h",
    project: env.SENTRY_PROJECT_ID ?? "-1",
  }).toString();
  const answer = await ask(url, token, errorsSchema);
  if (answer === "failed") return answer;
  return answer.groups.reduce(
    (sum, { totals }) => sum + (totals[field] ?? 0),
    0,
  );
}
