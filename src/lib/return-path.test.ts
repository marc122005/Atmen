import { beforeEach, describe, expect, it, vi } from "vitest";

import { setReturnPath, takeReturnPath } from "./return-path";

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

describe("the page to go back to after signing in", () => {
  it("works once", () => {
    setReturnPath("/e/abc_-123");
    expect(takeReturnPath()).toBe("/e/abc_-123");
    expect(takeReturnPath()).toBeNull();
  });

  it("can only be an emergency card", () => {
    for (const path of ["https://evil.test", "//evil.test/e/a", "/e/a/../b"]) {
      setReturnPath(path);
      expect(takeReturnPath()).toBeNull();
    }
  });
});
