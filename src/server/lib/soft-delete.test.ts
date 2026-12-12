import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  hideDeleted,
  SOFT_DELETE_LISTS,
  SOFT_DELETE_MODELS,
} from "./soft-delete";

const schema = readFileSync("prisma/schema.prisma", "utf8");

describe("soft delete lists", () => {
  /** Every `name Type[]` in the schema. */
  const lists = [...schema.matchAll(/^ {2}(\w+)\s+(\w+)\[\]/gm)].map(
    ([, name = "", type = ""]) => ({ name, type }),
  );

  it("names every list of a soft-deleted model in the schema", () => {
    const expected = lists.filter(({ type }) =>
      SOFT_DELETE_MODELS.includes(type),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(SOFT_DELETE_LISTS).toEqual(
      Object.fromEntries(expected.map(({ name, type }) => [name, type])),
    );
  });

  it("never uses one of those names for something else", () => {
    for (const { name, type } of lists)
      if (Object.hasOwn(SOFT_DELETE_LISTS, name))
        expect(type).toBe(SOFT_DELETE_LISTS[name]);
  });
});

describe("hideDeleted", () => {
  const NOT_DELETED = { deletedAt: null };

  it("adds to a condition without replacing it", () => {
    expect(
      hideDeleted("Invoice", "findMany", {
        where: { number: "1", AND: { status: "PAID" } },
      }),
    ).toEqual({
      where: { number: "1", AND: [{ status: "PAID" }, NOT_DELETED] },
    });
  });

  it("leaves other models, writes, and questions about deletedAt alone", () => {
    const where = { where: { id: "1" } };
    expect(hideDeleted("User", "findMany", where)).toEqual(where);
    expect(hideDeleted("Invoice", "create", where)).toEqual(where);
    const deleted = { where: { deletedAt: { not: null } } };
    expect(hideDeleted("Invoice", "findMany", deleted)).toEqual(deleted);
  });
});
