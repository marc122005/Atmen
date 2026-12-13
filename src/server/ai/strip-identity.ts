import "server-only";

const DIGIT = "[0-9٠-٩۰-۹]";
const ZERO = "[0٠۰]";
const ONE = "[1١۱]";
const TWO = "[2٢۲]";
const THREE = "[3٣۳]";
const SEPARATOR = "[ \\-]?";
/** Not inside a longer number, and not the decimals of one. */
const START = `(?<!${DIGIT}|${DIGIT}[.,])`;
const END = `(?!${DIGIT})`;

const digits = (count: number) => `(?:${SEPARATOR}${DIGIT}){${count}}`;
const number = (pattern: string) => new RegExp(START + pattern + END, "gu");

const MOBILE = `${ONE}[0125٠١٢٥۰۱۲۵]`;
/** 01-12, then 01-31. Keeps a row of lab values such as "240 130 95 142 180" from looking like an ID. */
const MONTH_AND_DAY = [
  `(?:${ZERO}${SEPARATOR}${DIGIT}|${ONE}${SEPARATOR}[0-2٠-٢۰-۲])`,
  `(?:[0-2٠-٢۰-۲]${SEPARATOR}${DIGIT}|${THREE}${SEPARATOR}[01٠١۰۱])`,
].join(SEPARATOR);

const IDENTIFIERS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu, "[email]"],
  [/\bMRN[\s:#-]*[\w-]*\d[\w-]*/giu, "[file number]"],
  // Any number with a country code. First, because "0020…" is as long as a national ID.
  [
    new RegExp(
      `(?:\\+|${START}${ZERO}{2})${DIGIT}(?:${SEPARATOR}${DIGIT}){7,14}${END}`,
      "gu",
    ),
    "[phone]",
  ],
  // Egyptian national ID: century, year, month, day, then 5 more digits.
  [number(`${DIGIT}{14}`), "[national ID]"],
  [
    number(
      `(?:${TWO}|${THREE})${digits(2)}${SEPARATOR}${MONTH_AND_DAY}${digits(7)}`,
    ),
    "[national ID]",
  ],
  // Egyptian mobile numbers. The first three digits are together, unlike those of a date.
  [number(`${ZERO}${MOBILE}${digits(8)}`), "[phone]"],
  [number(`${TWO}${ZERO}${MOBILE}${DIGIT}{8}`), "[phone]"],
  // Egyptian landlines.
  [number(`${ZERO}${DIGIT}{1,2}${SEPARATOR}${DIGIT}{7,8}`), "[phone]"],
];

/** Shorter parts, such as "Al", are also parts of normal words. */
const MIN_NAME_PART = 3;
const MARKS = "[\\p{Mn}ـ]*";
const SAME_LETTERS = ["اأإآٱ", "يىئ", "هة", "وؤ"];

/** The letter itself, or one that people type in its place. */
function toPattern(letter: string) {
  const same = SAME_LETTERS.find((letters) => letters.includes(letter));
  return (
    (same ? `[${same}]` : letter.replace(/[^\p{L}\p{N}]/gu, "\\$&")) + MARKS
  );
}

/** Each part of the name, also after "and", "to" or "with" in Arabic: "سلمى", "لسلمى". */
function getNamePatterns(names: string[]) {
  const parts = names
    .flatMap((name) => name.normalize("NFC").split(/[\s.,'’-]+/u))
    .map((part) => part.replace(/[\p{Mn}ـ]/gu, ""))
    .filter((part) => [...part].length >= MIN_NAME_PART);
  return [...new Set(parts)]
    .sort((a, b) => b.length - a.length)
    .map((part) => {
      const letters = [...part].map(toPattern).join("");
      return new RegExp(
        `(?<![\\p{L}\\p{N}])([وفبكل]?)${letters}(?![\\p{L}\\p{M}\\p{N}])`,
        "giu",
      );
    });
}

/**
 * Takes out what says who someone is, before text leaves for the AI provider (PRIV-06).
 * `names`: everyone the text may be about. Numbers, emails and file numbers are found by their shape.
 */
export function createIdentityStripper(names: string[]) {
  const namePatterns = getNamePatterns(names);
  return (text: string) => {
    let stripped = text.normalize("NFC");
    for (const [pattern, label] of IDENTIFIERS) {
      stripped = stripped.replace(pattern, label);
    }
    for (const pattern of namePatterns) {
      stripped = stripped.replace(pattern, "$1[name]");
    }
    return stripped;
  };
}
