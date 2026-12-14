/**
 * A spreadsheet runs a cell that begins with one of these as a formula. Someone else may have typed it, so
 * a `'` in front makes it plain text.
 */
const FORMULA = /^[=+\-@\t\r]/;

const toCell = (value: string | number) => {
  const text =
    typeof value === "string" && FORMULA.test(value)
      ? `'${value}`
      : String(value);
  return `"${text.replaceAll('"', '""')}"`;
};

/** A table as a CSV file. It starts with a BOM, or Excel shows Arabic as nonsense. */
export const toCsv = (rows: (string | number)[][]) =>
  `﻿${rows.map((row) => row.map(toCell).join(",")).join("\r\n")}\r\n`;
