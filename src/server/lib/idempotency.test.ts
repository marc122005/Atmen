import { describe, expect, it, vi } from "vitest";

import { runOnce } from "./idempotency";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));

const newRequest = () => ({
  userId: "user",
  action: "book",
  idempotencyKey: crypto.randomUUID(),
});

describe("runOnce (API-07)", () => {
  it("does the work once and gives the same answer again", async () => {
    const request = newRequest();
    const work = vi.fn(async () => "appointment");
    expect(await runOnce(request, work)).toBe("appointment");
    expect(await runOnce(request, work)).toBe("appointment");
    expect(work).toHaveBeenCalledOnce();
  });

  it("refuses a double click while the first is still running", async () => {
    const request = newRequest();
    const work = vi.fn(async () => "appointment");
    const [first, second] = await Promise.allSettled([
      runOnce(request, work),
      runOnce(request, work),
    ]);
    expect(first).toMatchObject({ value: "appointment" });
    expect(second).toMatchObject({ reason: { code: "CONFLICT" } });
    expect(work).toHaveBeenCalledOnce();
  });

  it("can be tried again after an error", async () => {
    const request = newRequest();
    const error = new Error("failed");
    await expect(runOnce(request, () => Promise.reject(error))).rejects.toBe(
      error,
    );
    expect(await runOnce(request, async () => "appointment")).toBe(
      "appointment",
    );
  });

  it("never mixes two people or two actions", async () => {
    const request = newRequest();
    await runOnce(request, async () => "first");
    const others = [
      { ...request, userId: "someone else" },
      { ...request, action: "pay" },
    ];
    for (const other of others)
      expect(await runOnce(other, async () => "second")).toBe("second");
  });
});
