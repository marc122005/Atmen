import { z } from "zod";

import { MAX_PAGE_SIZE } from "~/lib/constants";

const DEFAULT_PAGE_SIZE = 20;

/** Input of every list endpoint (API-06). `cursor` is the id of the last row of the page before. */
export const pageSchema = z.object({
  cursor: z.uuid().nullish(),
  limit: z.int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type PageInput = z.infer<typeof pageSchema>;

/** Created once per form, and sent again unchanged when the request is retried (API-07). */
export const idempotencyKeySchema = z.uuid();
