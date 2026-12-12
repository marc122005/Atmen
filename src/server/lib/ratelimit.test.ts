import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createMemoryStore,
  giveBackAttempt,
  MAX_ATTEMPTS,
  takeAttempt,
  WINDOW_MINUTES,
} from "./ratelimit";

// The real Upstash library, with only the network replaced.
vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    UPSTASH_REDIS_REST_URL: "https://redis.example.test",
    UPSTASH_REDIS_REST_TOKEN: "test-token",
    HMAC_KEY: Buffer.alloc(32, 2).toString("base64"),
    ENCRYPTION_KEY_V1: Buffer.alloc(32, 1).toString("base64"),
  },
}));
const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

/** What Redis answers to each command: attempts left, or -1 when there were too many. */
const answer = (remaining: number) =>
  fetchMock.mockImplementation((_url, init) => {
    // The library sends commands made at the same moment together.
    const commands = JSON.parse(init?.body as string) as unknown[];
    return Promise.resolve(
      Response.json(
        commands.map(() => ({ result: [remaining, MAX_ATTEMPTS] })),
      ),
    );
  });

const readCommands = () =>
  fetchMock.mock.calls.flatMap(
    ([, init]) => JSON.parse(init?.body as string) as unknown[][],
  );

describe("with Redis", () => {
  it("allows or refuses what Redis says", async () => {
    answer(4);
    expect(await takeAttempt("sign-in", ["a@example.test"])).toBe(true);
    answer(-1);
    expect(await takeAttempt("sign-in", ["b@example.test"])).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("never sends the email or IP address itself", async () => {
    answer(4);
    await takeAttempt("sign-in", ["c@example.test", "203.0.113.7"]);
    await giveBackAttempt("sign-in", ["c@example.test", "203.0.113.7"]);
    expect(captureException).not.toHaveBeenCalled();
    // The last value is how much to count: 1, then 1 back.
    expect(readCommands().map((command) => command.at(-1))).toEqual([
      1, 1, -1, -1,
    ]);
    const sent = JSON.stringify(fetchMock.mock.calls);
    expect(sent).toContain("atmen:ratelimit:sign-in:");
    expect(sent).not.toContain("c@example.test");
    expect(sent).not.toContain("203.0.113.7");
  });

  it("lets people in and reports it when Redis is down", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    expect(await takeAttempt("sign-in", ["d@example.test"])).toBe(true);
    expect(captureException).toHaveBeenCalledOnce();
  });
});

describe("in memory", () => {
  it("refuses the sixth attempt until the oldest is 15 minutes old", async () => {
    vi.useFakeTimers();
    const store = createMemoryStore();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)
      expect(await store.take("a")).toBe(true);
    expect(await store.take("a")).toBe(false);
    expect(await store.take("b")).toBe(true);

    vi.advanceTimersByTime(WINDOW_MINUTES * 60_000 - 1);
    expect(await store.take("a")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(await store.take("a")).toBe(true);
  });
});
