/** The invisible character between them keeps two Arabic letters from joining into one shape. */
export const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("‌");

/** First names that are only complete with the word after them, such as عبد الرحمن. */
const FIRST_OF_TWO = /^(عبد|أبو|ابو|abd|abdel|abdul|abu|abo)$/i;

export function getFirstName(name: string) {
  const [first = "", second] = name.trim().split(/\s+/);
  return second && FIRST_OF_TWO.test(first) ? `${first} ${second}` : first;
}
