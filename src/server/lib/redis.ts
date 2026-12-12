import "server-only";

import { Redis } from "@upstash/redis";

import { env } from "~/env";

/** Only for production. Tests and development keep things in memory instead. */
export const createRedis = () =>
  new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
    enableTelemetry: false,
    retry: { retries: 1 },
  });
