import { afterEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://localhost/test",
  UPSTASH_REDIS_REST_URL: "https://redis.example.test",
  UPSTASH_REDIS_REST_TOKEN: "test-token",
}));
vi.mock("~/env", () => ({ env }));
const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
  env.NODE_ENV = "test";
});

const entry = (topic: string, input = "a") => ({ topic, input, seconds: 60 });

it("loads once, until the time is up", async () => {
  vi.useFakeTimers();
  const { cached } = await import("./cache");
  const load = vi.fn(async () => ["doctor"]);
  expect(await cached(entry("time"), load)).toEqual(["doctor"]);
  expect(await cached(entry("time"), load)).toEqual(["doctor"]);
  expect(load).toHaveBeenCalledTimes(1);
  await cached(entry("time", "b"), load);
  expect(load).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(60_000);
  await cached(entry("time"), load);
  expect(load).toHaveBeenCalledTimes(3);
});

it("remembers that there is nothing", async () => {
  const { cached } = await import("./cache");
  const load = vi.fn(async () => null);
  await cached(entry("nothing"), load);
  expect(await cached(entry("nothing"), load)).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
});

it("forgets one topic at once (PERF-02)", async () => {
  const { cached, forget } = await import("./cache");
  const load = vi.fn(async () => 1);
  const other = vi.fn(async () => 1);
  await cached(entry("changed"), load);
  await cached(entry("other"), other);
  await forget("changed");
  await cached(entry("changed"), load);
  await cached(entry("other"), other);
  expect(load).toHaveBeenCalledTimes(2);
  expect(other).toHaveBeenCalledTimes(1);
});

it("doesn't keep an answer from before a change that happened meanwhile", async () => {
  const { cached, forget } = await import("./cache");
  await cached(entry("race"), async () => {
    await forget("race");
    return "old";
  });
  expect(await cached(entry("race"), async () => "new")).toBe("new");
});

it("still works when Redis is down (PERF-03)", async () => {
  env.NODE_ENV = "production";
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  const { cached, forget } = await import("./cache");
  expect(await cached(entry("down"), async () => "fresh")).toBe("fresh");
  await expect(forget("down")).resolves.toBeNull();
  expect(captureException).toHaveBeenCalled();
});
