import "server-only";

import type { PageInput } from "~/schemas/api";

/** For `findMany`. Its `orderBy` must end with `id`, or rows could be skipped or shown twice. */
export const pageArgs = ({ cursor, limit }: PageInput) => ({
  // One more than asked, to know if there is a next page.
  take: limit + 1,
  ...(cursor && { cursor: { id: cursor }, skip: 1 }),
});

export function toPage<T extends { id: string }>(
  rows: T[],
  { limit }: PageInput,
) {
  const items = rows.slice(0, limit);
  return {
    items,
    nextCursor: rows.length > limit ? items.at(-1)!.id : null,
  };
}
