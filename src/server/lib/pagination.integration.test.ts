import { expect, it } from "vitest";

import { MAX_PAGE_SIZE } from "~/lib/constants";
import { pageSchema } from "~/schemas/api";
import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";
import { pageArgs, toPage } from "./pagination";

setupTestDatabase();

it("goes through every row once, a page at a time (API-06)", async () => {
  await db.specialty.createMany({
    data: Array.from({ length: 5 }, (_, index) => ({
      slug: `${index}`,
      nameAr: "Same",
      nameEn: "Same",
    })),
  });
  const seen: string[] = [];
  const sizes: number[] = [];
  let cursor: string | null = null;
  do {
    const input = pageSchema.parse({ cursor, limit: 2 });
    const rows = await db.specialty.findMany({
      ...pageArgs(input),
      orderBy: [{ nameEn: "asc" }, { id: "asc" }],
      select: { id: true, slug: true },
    });
    const page = toPage(rows, input);
    seen.push(...page.items.map(({ slug }) => slug));
    sizes.push(page.items.length);
    cursor = page.nextCursor;
  } while (cursor);
  expect(sizes).toEqual([2, 2, 1]);
  expect(seen.sort()).toEqual(["0", "1", "2", "3", "4"]);
});

it("never returns more than 50 at once", () => {
  expect(pageSchema.safeParse({ limit: MAX_PAGE_SIZE }).success).toBe(true);
  for (const limit of [MAX_PAGE_SIZE + 1, 0, 1.5])
    expect(pageSchema.safeParse({ limit }).success).toBe(false);
});
