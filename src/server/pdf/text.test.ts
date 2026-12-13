import { describe, expect, it } from "vitest";

import { loadPrintable, loadShorten } from "./text";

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

describe("text that is too long", () => {
  const ROOM = { width: 100, fontSize: 8, isBold: true, lines: 1 };

  it("stays the same when it fits", async () => {
    const shorten = await loadShorten();
    expect(shorten("Penicillin", ROOM)).toBe("Penicillin");
    expect(shorten("بنسلين", ROOM)).toBe("بنسلين");
    expect(shorten("", ROOM)).toBe("");
  });

  it("ends after a whole word with a …, in both languages", async () => {
    const shorten = await loadShorten();
    for (const text of [
      "Amoxicillin and clavulanic acid with more",
      "فول سوداني ومكسرات من كل الأنواع المعروفة",
    ]) {
      const short = shorten(text, ROOM);
      expect(short).toMatch(/[^ ]…$/);
      expect(text.startsWith(`${short.slice(0, -1)} `)).toBe(true);
    }
    expect(shorten("x".repeat(200), ROOM)).toMatch(/^x{5,}…$/);
  });

  it("can use more lines", async () => {
    const shorten = await loadShorten();
    const room = { ...ROOM, lines: 2 };
    expect(shorten("Asthma and a pacemaker\nsince 2019", room)).toBe(
      "Asthma and a pacemaker\nsince 2019",
    );
    expect(shorten("word ".repeat(40), room)).toMatch(/^[^…\n]+\n[^…\n]+…$/);
  });
});
