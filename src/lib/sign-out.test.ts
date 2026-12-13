import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as SignOut from "./sign-out";

const server = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("~/lib/auth-client", () => ({ authClient: server }));

const assign = vi.fn();
let page: typeof SignOut;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubGlobal("window", { location: { assign } });
  server.signOut.mockResolvedValue({ error: null });
  // Like opening a page: nothing is remembered from the one before.
  vi.resetModules();
  page = await import("./sign-out");
});
afterEach(() => vi.unstubAllGlobals());

describe("signing out", () => {
  it("goes to sign-in, also when the page notices the session is gone", async () => {
    let answer: (value: { error: null }) => void = () => undefined;
    server.signOut.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    const button = page.signOut();
    const guard = page.leaveExpiredSession();
    answer({ error: null });
    expect(await button).toBe(true);
    await guard;
    await page.leaveExpiredSession();
    expect(assign.mock.calls).toEqual([["/sign-in"]]);
  });

  it("stays on the page if it didn't work", async () => {
    server.signOut.mockResolvedValue({ error: { status: 500 } });
    expect(await page.signOut()).toBe(false);
    server.signOut.mockRejectedValue(new Error("offline"));
    expect(await page.signOut()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("says so when the session ended by itself, even offline or after a failed try", async () => {
    server.signOut.mockRejectedValue(new Error("offline"));
    await page.signOut();
    await page.leaveExpiredSession();
    expect(assign.mock.calls).toEqual([["/sign-in?session=expired"]]);
  });
});
