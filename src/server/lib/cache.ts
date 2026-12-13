import "server-only";

import { createHash, randomUUID } from "node:crypto";

import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";
import { logger } from "~/server/lib/logger";
import { createRedis } from "~/server/lib/redis";

/** Longer than any entry lives, so old entries can't come back when the version itself expires. */
const VERSION_SECONDS = 24 * 60 * 60;
const MAX_ENTRY_SECONDS = 60 * 60;
const TIMEOUT_MS = 500;

/** What survives being written as JSON. Dates don't: keep them as text. */
export type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

type Store = {
  get: (key: string) => Promise<Json | null>;
  set: (key: string, value: Json, seconds: number) => Promise<unknown>;
};

function createRedisStore(): Store {
  const redis = createRedis();
  return {
    get: (key) => redis.get<Json>(key),
    set: (key, value, seconds) => redis.set(key, value, { ex: seconds }),
  };
}

type Entries = Map<string, { value: string; expiresAt: number }>;

/** For tests and development only: each server of the real app would remember on its own. */
function createMemoryStore(): Store {
  // Next.js loads this file once for pages and once for the API. Both have to see a change.
  const shared = globalThis as { cacheEntries?: Entries };
  const entries: Entries = (shared.cacheEntries ??= new Map<
    string,
    { value: string; expiresAt: number }
  >());
  return {
    get: async (key) => {
      const entry = entries.get(key);
      return entry && entry.expiresAt > Date.now()
        ? (JSON.parse(entry.value) as Json)
        : null;
    },
    set: async (key, value, seconds) =>
      entries.set(key, {
        value: JSON.stringify(value),
        expiresAt: Date.now() + seconds * 1000,
      }),
  };
}

const store =
  env.NODE_ENV === "production" ? createRedisStore() : createMemoryStore();

const hash = (text: string) =>
  createHash("sha256").update(text).digest("base64url");
/** Entries belong to one database, so another environment with the same Redis never shows them. */
const PREFIX = `atmen:cache:${hash(env.DATABASE_URL).slice(0, 12)}`;

/** Without Redis everything still works, only slower (PERF-03). */
async function orNull<T>(work: Promise<T>) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Redis took too long")),
          TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    logger.error({ err: error }, "cache not used");
    Sentry.captureException(error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Remembers what `load` gives for `seconds` (PERF-02). Public data only, never anything about a patient
 * (PERF-01). `topic` is what `forget` clears, such as "directory". `input` is everything the answer
 * depends on.
 */
export async function cached<T extends Json>(
  { topic, input, seconds }: { topic: string; input: Json; seconds: number },
  load: () => Promise<T>,
): Promise<T> {
  // Read before loading: if the data changes meanwhile, the old answer is kept under the old version.
  const version = await orNull(
    store.get(`${PREFIX}:${topic}:version`).then((value) => value ?? "first"),
  );
  if (version === null) return load();
  const key = `${PREFIX}:${topic}:${version as string}:${hash(JSON.stringify(input))}`;
  // In a list, so an answer of null is remembered too.
  const entry = (await orNull(store.get(key))) as [T] | null;
  if (entry) return entry[0];
  const value = await load();
  await orNull(store.set(key, [value], Math.min(seconds, MAX_ENTRY_SECONDS)));
  return value;
}

/** Call after the change is saved, not inside its transaction. */
export const forget = (topic: string) =>
  orNull(
    store.set(`${PREFIX}:${topic}:version`, randomUUID(), VERSION_SECONDS),
  );
