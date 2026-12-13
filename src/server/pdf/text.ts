import "server-only";

import { join } from "node:path";

import { Font } from "@react-pdf/renderer";

/** Tajawal comes as one file for each script, so text is set in both (UI-14). */
export const PDF_FONTS = ["TajawalArabic", "TajawalLatin"];

// Next.js has to be told to ship these files: see `outputFileTracingIncludes` in next.config.ts.
const FONT_FOLDER = join(
  process.cwd(),
  "node_modules/@fontsource/tajawal/files",
);
const SCRIPT_OF = { TajawalArabic: "arabic", TajawalLatin: "latin" };

for (const [family, script] of Object.entries(SCRIPT_OF))
  Font.register({
    family,
    fonts: [400, 700].map((fontWeight) => ({
      src: join(FONT_FOLDER, `tajawal-${script}-${fontWeight}-normal.woff`),
      fontWeight,
    })),
  });

// Breaking words with a hyphen is wrong in Arabic, and for names of medicines. Only a word too long for
// any line, such as a link, may break.
const LONGEST_WORD = 30;
Font.registerHyphenationCallback((word) =>
  word.length > LONGEST_WORD
    ? (word.match(new RegExp(`.{1,${LONGEST_WORD}}`, "gu")) ?? [word])
    : [word],
);

/** Signs Tajawal doesn't have, and what means the same. */
const SAME_AS: Record<string, string> = {
  "≤": "<=",
  "≥": ">=",
  "≈": "~",
  "−": "-",
  "‑": "-",
  "→": "->",
  μ: "µ",
  α: "alpha",
  β: "beta",
  γ: "gamma",
  δ: "delta",
  "\t": " ",
  " ": " ",
  " ": " ",
};
const INVISIBLE = /[​-‏‪-‮⁠-⁩️﻿]/gu;

type Glyphs = { hasGlyphForCodePoint: (codePoint: number) => boolean };

/**
 * A PDF leaves out what its font doesn't have without a word, and in a medical record "≤ 5" would become
 * "5". This writes the same in other signs, or a "?" so it shows that something is missing.
 */
export async function loadPrintable() {
  const fonts = await Promise.all(
    PDF_FONTS.map(async (fontFamily) => {
      await Font.load({ fontFamily });
      const font = Font.getFont({ fontFamily }) as
        { data?: Glyphs } | undefined;
      if (!font?.data) throw new Error("A PDF font did not load");
      return font.data;
    }),
  );
  const isKnown = (sign: string) =>
    sign === "\n" ||
    fonts.some((font) => font.hasGlyphForCodePoint(sign.codePointAt(0)!));
  return (text: string) =>
    Array.from(
      text.normalize("NFC").replaceAll("\r\n", "\n").replace(INVISIBLE, ""),
      (sign) => (isKnown(sign) ? sign : (SAME_AS[sign] ?? "?")),
    ).join("");
}
export type Printable = Awaited<ReturnType<typeof loadPrintable>>;

type Measured = Glyphs & {
  unitsPerEm: number;
  glyphForCodePoint: (codePoint: number) => { advanceWidth: number };
};
type Room = { width: number; fontSize: number; isBold: boolean; lines: number };

/**
 * Shortens text to what fits, with a "…". The PDF library can do this too, but it takes the "…" from the
 * wrong one of our two fonts, and then Arabic text ends in a letter that isn't there.
 */
export async function loadShorten() {
  const getFonts = (fontWeight: number) =>
    Promise.all(
      PDF_FONTS.map(async (fontFamily) => {
        await Font.load({ fontFamily, fontWeight });
        const font = Font.getFont({ fontFamily, fontWeight }) as
          { data?: Measured } | undefined;
        if (!font?.data) throw new Error("A PDF font did not load");
        return font.data;
      }),
    );
  const [normal, bold] = await Promise.all([getFonts(400), getFonts(700)]);

  return (text: string, { width, fontSize, isBold, lines }: Room) => {
    const fonts = isBold ? bold : normal;
    // Arabic letters are measured on their own, which is a little wider than joined: never too long.
    const fits = (part: string) => {
      let total = 0;
      for (const sign of part) {
        const codePoint = sign.codePointAt(0)!;
        const font =
          fonts.find((one) => one.hasGlyphForCodePoint(codePoint)) ?? fonts[0]!;
        total +=
          (font.glyphForCodePoint(codePoint).advanceWidth / font.unitsPerEm) *
          fontSize;
      }
      return total <= width;
    };

    const words = text.split(/\s+/).filter(Boolean);
    const done: string[] = [];
    let line = "";
    for (const word of words) {
      const longer = line ? `${line} ${word}` : word;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line && done.length + 1 < lines && fits(word)) {
        done.push(line);
        line = word;
        continue;
      }
      // The last line: as many whole words as fit, or part of a word when it is the only one.
      let last = line || word;
      while (last && !fits(`${last}…`))
        last = last.includes(" ")
          ? last.slice(0, last.lastIndexOf(" "))
          : Array.from(last).slice(0, -1).join("");
      return [...done, `${last}…`].join("\n");
    }
    return [...done, line].join("\n");
  };
}
export type Shorten = Awaited<ReturnType<typeof loadShorten>>;
