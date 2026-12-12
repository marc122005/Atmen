import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runOnce } from "./idempotency";

// The real Upstash library, with only the network replaced.
vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    UPSTASH_REDIS_REST_URL: "https://redis.example.test",
    UPSTASH_REDIS_REST_TOKEN: "test-token",
  },
}));
const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

const request = { userId: "user", action: "book", idempotencyKey: "key" };
const KEY = "atmen:once:book:user:key";

const commands: unknown[] = [];
let answer: (command: unknown[]) => unknown;
beforeEach(() => {
  commands.length = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const batch = JSON.parse(init.body as string) as unknown[][];
    commands.push(...batch);
    return Response.json(batch.map((item) => ({ result: answer(item) })));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("only adds the key when it is new, then remembers the id for a day", async () => {
  answer = () => "OK";
  expect(await runOnce(request, async () => "appointment")).toBe("appointment");
  expect(commands).toEqual([
    ["set", KEY, "running", "nx", "ex", 600],
    ["set", KEY, "appointment", "ex", 86_400],
  ]);
});

it("gives the first answer again", async () => {
  // Redis answers null when `nx` finds the key.
  answer = ([name]) => (name === "get" ? "appointment" : null);
  const work = vi.fn(async () => "another");
  expect(await runOnce(request, work)).toBe("appointment");
  expect(work).not.toHaveBeenCalled();
});

it("does nothing when Redis is down", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
  const work = vi.fn(async () => "appointment");
  await expect(runOnce(request, work)).rejects.toThrow("down");
  expect(work).not.toHaveBeenCalled();
});

it("doesn't call finished work a failure", async () => {
  answer = () => "OK";
  const work = async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
    return "appointment";
  };
  expect(await runOnce(request, work)).toBe("appointment");
  expect(captureException).toHaveBeenCalledOnce();
});
