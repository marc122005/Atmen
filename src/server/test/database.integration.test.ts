import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { isDatabaseHealthy } from "~/server/services/health";

import { resetDatabase, setupTestDatabase } from "./database";

setupTestDatabase();

const countRows = async () => {
  const [row] = await db.$queryRaw<[{ count: number }]>`
    SELECT count(*)::int AS count FROM "Reset probe"`;
  return row.count;
};

describe("test database", () => {
  beforeAll(async () => {
    // Quoted name with a space: table names must be escaped when they are emptied.
    await db.$executeRaw`CREATE TABLE "Reset probe" (id int)`;
  });
  afterAll(async () => {
    await db.$executeRaw`DROP TABLE "Reset probe"`;
  });

  it("is a real Postgres, separate from the development one", async () => {
    const [row] = await db.$queryRaw<[{ name: string }]>`
      SELECT current_database() AS name`;
    expect(row.name).toMatch(/_test$/);
    await expect(isDatabaseHealthy()).resolves.toBe(true);
  });

  it("empties every table on reset", async () => {
    await db.$executeRaw`INSERT INTO "Reset probe" VALUES (1), (2)`;
    expect(await countRows()).toBe(2);
    await resetDatabase();
    expect(await countRows()).toBe(0);
  });

  it("lets a test leave rows behind", async () => {
    await db.$executeRaw`INSERT INTO "Reset probe" VALUES (1)`;
    expect(await countRows()).toBe(1);
  });

  it("starts the next test empty", async () => {
    expect(await countRows()).toBe(0);
  });
});
