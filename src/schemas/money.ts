import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";

const PIASTERS_PER_POUND = 100;
export const MAX_FEE_PIASTERS = 100_000 * PIASTERS_PER_POUND;

/** A number typed in a form, also in Arabic digits. Null when it is empty. */
export const typedNumber = (format: RegExp) =>
  z
    .string()
    .transform((value) => toWesternDigits(value).replace(/[\s,]/g, ""))
    .pipe(z.string().regex(format))
    .transform((value) => (value ? Number(value) : null));

/** "550" or "550.50" pounds, in piasters (DATA-04). */
export const typedPounds = typedNumber(/^(\d{1,9}(\.\d{1,2})?)?$/).transform(
  (pounds) =>
    pounds === null ? null : Math.round(pounds * PIASTERS_PER_POUND),
);

export const toPounds = (piasters: number | null) =>
  piasters === null ? "" : String(piasters / PIASTERS_PER_POUND);
