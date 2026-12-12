import "server-only";

import * as Sentry from "@sentry/nextjs";
import { TRPCError } from "@trpc/server";

import { env } from "~/env";
import { logger } from "~/server/lib/logger";
import { createRedis } from "~/server/lib/redis";

/** Longer than any request can run, so a request that crashed can be tried again after this. */
const RUNNING_SECONDS = 10 * 60;
const FINISHED_SECONDS = 24 * 60 * 60;
const RUNNING = "running";

type Store = {
  /** False if the key was already there. */
  add: (key: string, value: string, seconds: number) => Promise<boolean>;
  set: (key: string, value: string, seconds: number) => Promise<void>;
  get: (key: string) => Promise<string | null>;
  remove: (key: string) => Promise<void>;
};

function createRedisStore(): Store {
  const redis = createRedis();
  return {
    add: async (key, value, seconds) =>
      (await redis.set(key, value, { nx: true, ex: seconds })) === "OK",
    set: async (key, value, seconds) => {
      await redis.set(key, value, { ex: seconds });
    },
    get: (key) => redis.get<string>(key),
    remove: async (key) => {
      await redis.del(key);
    },
  };
}

/** For tests and development only: each server of the real app would remember on its own. */
function createMemoryStore(): Store {
  const entries = new Map<string, { value: string; expiresAt: number }>();
  const read = (key: string) => {
    const entry = entries.get(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : null;
  };
  const write = (key: string, value: string, seconds: number) =>
    entries.set(key, { value, expiresAt: Date.now() + seconds * 1000 });
  return {
    add: async (key, value, seconds) => {
      if (read(key) !== null) return false;
      write(key, value, seconds);
      return true;
    },
    set: async (...entry) => void write(...entry),
    get: async (key) => read(key),
    remove: async (key) => void entries.delete(key),
  };
}

const store =
  env.NODE_ENV === "production" ? createRedisStore() : createMemoryStore();

/**
 * Runs `work` once, however often the same request arrives (API-07). Sending it again gives the first
 * answer, or CONFLICT while the first is still running. After an error it can be tried again.
 *
 * `work` returns the id of what it made. Only that id is remembered, so no medical data goes to Redis.
 * If Redis is down this throws before `work` starts: not booking is better than paying twice.
 */
export async function runOnce(
  request: { userId: string; action: string; idempotencyKey: string },
  work: () => Promise<string>,
): Promise<string> {
  const { userId, action, idempotencyKey } = request;
  const key = `atmen:once:${action}:${userId}:${idempotencyKey}`;

  if (!(await store.add(key, RUNNING, RUNNING_SECONDS))) {
    const result = await store.get(key);
    if (result === null || result === RUNNING)
      throw new TRPCError({ code: "CONFLICT", message: "ALREADY_RUNNING" });
    return result;
  }

  let id: string;
  try {
    id = await work();
  } catch (error) {
    await orReport(store.remove(key));
    throw error;
  }
  // The work is done, so a problem here must not look like a failure.
  await orReport(store.set(key, id, FINISHED_SECONDS));
  return id;
}

async function orReport(work: Promise<void>) {
  try {
    await work;
  } catch (error) {
    logger.error({ err: error }, "idempotency key not updated");
    Sentry.captureException(error);
  }
}
