import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createIdleTimer } from "./idle-timer";

const MINUTE = 60_000;
const IDLE_SECONDS = 15 * 60;

const renew = vi.fn<() => Promise<"active" | "ended" | "unknown">>();
const onWarning = vi.fn();
const onEnd = vi.fn();
let renewedAt: number;

const start = () =>
  createIdleTimer({
    idleSeconds: IDLE_SECONDS,
    renew,
    shared: { get: () => renewedAt, set: (time) => (renewedAt = time) },
    onWarning,
    onEnd,
  });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  renew.mockResolvedValue("active");
  renewedAt = 0;
});
afterEach(() => vi.useRealTimers());

describe("createIdleTimer", () => {
  it("warns a minute before the end, then ends once", async () => {
    start();
    await wait(14 * MINUTE - 2_000);
    expect(onWarning).not.toHaveBeenCalled();
    await wait(2_000);
    expect(onWarning).toHaveBeenLastCalledWith(true);
    expect(onEnd).not.toHaveBeenCalled();
    await wait(5 * MINUTE);
    expect(onEnd).toHaveBeenCalledTimes(1);
    // Only for opening the page: waiting is not using it.
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("tells the server about work, at most once a minute", async () => {
    const { touch } = start();
    for (let second = 0; second < 30 * 60; second += 5) {
      touch();
      await wait(5_000);
    }
    expect(onWarning).not.toHaveBeenCalled();
    expect(renew.mock.calls.length).toBeGreaterThan(20);
    expect(renew.mock.calls.length).toBeLessThanOrEqual(31);
  });

  it("goes on after the button, and not because of a moved mouse", async () => {
    const { touch, extend } = start();
    await wait(14 * MINUTE);
    touch();
    await wait(5_000);
    expect(renew).toHaveBeenCalledTimes(1);
    await extend();
    expect(onWarning).toHaveBeenLastCalledWith(false);
    await wait(13 * MINUTE);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("follows work in another tab", async () => {
    start();
    await wait(14 * MINUTE);
    renewedAt = Date.now();
    await wait(1_000);
    expect(onWarning).toHaveBeenLastCalledWith(false);
    await wait(10 * MINUTE);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("ends when the server says so, but not for a failed connection", async () => {
    renew.mockResolvedValue("unknown");
    const { extend } = start();
    await wait(MINUTE);
    expect(onEnd).not.toHaveBeenCalled();
    renew.mockResolvedValue("ended");
    await extend();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("ends right away after the computer slept", async () => {
    start();
    await wait(0);
    vi.setSystemTime(Date.now() + 60 * MINUTE);
    await wait(1_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
