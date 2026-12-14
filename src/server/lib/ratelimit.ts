import "server-only";

import * as Sentry from "@sentry/nextjs";
import { Ratelimit } from "@upstash/ratelimit";

import { env } from "~/env";
import { ATTEMPT_WINDOW_MINUTES } from "~/lib/constants";
import { blindIndex } from "~/server/lib/encryption";
import { logger } from "~/server/lib/logger";
import { createRedis } from "~/server/lib/redis";

/** Attempts allowed for each kind of action, per account and per IP address (AUTH-07). */
export const MAX_ATTEMPTS = 5;
export const WINDOW_MINUTES = ATTEMPT_WINDOW_MINUTES;

const WINDOW_MS = WINDOW_MINUTES * 60_000;
const REDIS_TIMEOUT_MS = 2_000;

type LimitedAction =
  | "sign-in"
  | "code"
  | "password-reset"
  | "sign-up"
  | "license-upload"
  | "national-id"
  | "family-invite"
  | "clinic-invite"
  | "clinic-link";

type Store = {
  /** Counts one attempt. False when there were too many already. */
  take: (key: string) => Promise<boolean>;
  giveBack: (key: string) => Promise<void>;
};

function createRedisStore(): Store {
  const limiter = new Ratelimit({
    redis: createRedis(),
    limiter: Ratelimit.slidingWindow(MAX_ATTEMPTS, `${WINDOW_MINUTES} m`),
    prefix: "atmen:ratelimit",
    timeout: REDIS_TIMEOUT_MS,
  });
  return {
    take: async (key) => {
      const { success, reason } = await limiter.limit(key);
      // The library lets the attempt through by itself when Redis is too slow.
      if (reason === "timeout") throw new Error("Redis took too long");
      return success;
    },
    giveBack: async (key) => {
      await limiter.limit(key, { rate: -1 });
    },
  };
}

/** For tests and development only: each server of the real app would count on its own. */
export function createMemoryStore(): Store & { clear: () => void } {
  const attempts = new Map<string, number[]>();
  return {
    take: (key) => {
      const start = Date.now() - WINDOW_MS;
      const recent = (attempts.get(key) ?? []).filter((time) => time > start);
      const isAllowed = recent.length < MAX_ATTEMPTS;
      if (isAllowed) recent.push(Date.now());
      attempts.set(key, recent);
      return Promise.resolve(isAllowed);
    },
    giveBack: (key) => {
      attempts.get(key)?.pop();
      return Promise.resolve();
    },
    clear: () => attempts.clear(),
  };
}

const memoryStore = createMemoryStore();
const store = env.NODE_ENV === "production" ? createRedisStore() : memoryStore;

/** Tests only. */
export const clearAttempts = memoryStore.clear;

/**
 * If Redis is down the attempt goes through and we are told about it. Refusing would lock every patient
 * and doctor out, and wrong codes are still limited by Better Auth itself.
 */
async function orAllow<T>(work: Promise<T>, fallback: T) {
  try {
    return await work;
  } catch (error) {
    logger.error({ err: error }, "rate limit not checked");
    Sentry.captureException(error);
    return fallback;
  }
}

/** Hashed, so Redis never holds an email or IP address. */
const getKeys = (action: LimitedAction, subjects: (string | null)[]) =>
  subjects
    .filter((subject) => subject !== null && subject.trim() !== "")
    .map((subject) => `${action}:${blindIndex(subject!)}`);

/**
 * Counts one attempt for each subject, such as an email and an IP address. False when any of them had
 * too many. An unknown subject (null) is not counted.
 */
export async function takeAttempt(
  action: LimitedAction,
  subjects: (string | null)[],
) {
  const results = await Promise.all(
    getKeys(action, subjects).map((key) => orAllow(store.take(key), true)),
  );
  const isAllowed = results.every(Boolean);
  if (!isAllowed) logger.warn({ action }, "too many attempts");
  return isAllowed;
}

/** Undoes `takeAttempt`, for an attempt that turned out to be fine. */
export async function giveBackAttempt(
  action: LimitedAction,
  subjects: (string | null)[],
) {
  await Promise.all(
    getKeys(action, subjects).map((key) =>
      orAllow(store.giveBack(key), undefined),
    ),
  );
}
