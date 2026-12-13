import { describe, expect, it } from "vitest";

import { loadPrintable } from "./text";

describe("text in a PDF", () => {
  it("keeps Arabic, English and numbers", async () => {
    const toPrintable = await loadPrintable();
    const text = "حساسية: لا إله، الآن ١٢٣ — Café 5.6 % (20 µg)\n10³";
    expect(toPrintable(text)).toBe(text);
  });

  it("never loses a sign without showing it", async () => {
    const toPrintable = await loadPrintable();
    expect(toPrintable("≤ 130")).toBe("<= 130");
    expect(toPrintable("≥ 4, 20 μg")).toBe(">= 4, 20 µg");
    expect(toPrintable("β-blocker 😀")).toBe("beta-blocker ?");
    // Only these, which say nothing themselves.
    expect(toPrintable("⁦a⁩‏")).toBe("a");
  });
});
