import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

const token = (name: string) => {
  const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(css)?.[1];
  if (!hex) throw new Error(`Missing token --${name}`);
  return hex;
};

const luminance = (hex: string) => {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
};

const contrast = (a: string, b: string) => {
  const [first, second] = [luminance(token(a)), luminance(token(b))];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

describe("design token contrast (WCAG AA, UI-03)", () => {
  it.each([
    ["ink", "cream"],
    ["ink", "white"],
    ["ink", "ai"],
    ["ink", "terracotta-soft"],
    ["ink-muted", "cream"],
    ["ink-muted", "white"],
    ["ink-muted", "sand"],
    ["ink-muted", "ai"],
    ["emerald", "white"],
    ["emerald", "cream"],
    ["emerald", "sage"],
    ["emerald", "ai"],
    ["white", "emerald-hover"],
    ["terracotta-text", "white"],
    ["terracotta-text", "terracotta-soft"],
    ["amber-text", "amber-soft"],
    ["mint", "admin"],
    ["sage", "admin-surface"],
  ])("%s text on %s is at least 4.5:1", (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("terracotta is readable as large text only", () => {
    expect(contrast("terracotta", "white")).toBeGreaterThanOrEqual(3);
    expect(contrast("terracotta", "white")).toBeLessThan(4.5);
  });
});
