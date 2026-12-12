import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const log = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }));
vi.mock("./logger", () => ({ logger: log }));

import { guardConsole } from "./console-guard";

describe("guardConsole (PRIV-04)", () => {
  const original = { error: console.error, warn: console.warn };

  beforeEach(() => {
    log.error.mockReset();
    log.warn.mockReset();
    guardConsole();
  });
  afterEach(() => {
    Object.assign(console, original);
  });

  it("hands errors to the logger, which removes their message", () => {
    const error = new Error("No record for Salma Hassan");
    console.error("⨯", error);
    expect(log.error).toHaveBeenCalledExactlyOnceWith({ err: error }, "⨯");
  });

  it("drops objects and extra text printed by libraries", () => {
    console.warn("Deprecated option", { name: "Salma Hassan" }, "Salma Hassan");
    expect(log.warn).toHaveBeenCalledExactlyOnceWith({}, "Deprecated option");
  });

  it("does not print the stack of an error as text", () => {
    console.error("Error: No record for Salma Hassan\n    at book.ts:1:1");
    expect(JSON.stringify(log.error.mock.calls)).not.toContain("Salma");
  });
});
