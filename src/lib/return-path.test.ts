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

  it("can be booking a doctor", () => {
    setReturnPath("/patient/book?doctor=019e0000-00ab");
    expect(takeReturnPath()).toBe("/patient/book?doctor=019e0000-00ab");
  });

  it("can be an invitation to a clinic", () => {
    setReturnPath("/invitation/abc_-123");
    expect(takeReturnPath()).toBe("/invitation/abc_-123");
  });

  it("can't be anything else", () => {
    for (const path of [
      "https://evil.test",
      "//evil.test/e/a",
      "/e/a/../b",
      "/invitation/a/../b",
      "/patient/book?doctor=a&x=//evil.test",
    ]) {
      setReturnPath(path);
      expect(takeReturnPath()).toBeNull();
    }
  });
});
