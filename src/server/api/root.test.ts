import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { appRouter } from "./root";

// Only the list of procedures is needed here, not the database.
vi.mock("~/server/auth", () => ({ auth: {} }));
vi.mock("~/server/lib/clinic-db", () => ({}));
vi.mock("~/server/db", () => ({ db: {} }));

const FROM_SESSION = ["userId", "clinicId", "role"];

/** Fields, at any depth, that only the session may decide. */
function findForbiddenFields(schema: z.ZodType) {
  const found: string[] = [];
  JSON.stringify(
    z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }),
    (key, value: unknown) => {
      if (key === "properties")
        found.push(
          ...Object.keys(value as object).filter((name) =>
            FROM_SESSION.includes(name),
          ),
        );
      return value;
    },
  );
  return found;
}

describe("inputs", () => {
  it("finds a forbidden field wherever it is", () => {
    const schema = z.object({
      rows: z.array(z.object({ clinicId: z.uuid(), date: z.date() })),
    });
    expect(findForbiddenFields(schema)).toEqual(["clinicId"]);
    expect(findForbiddenFields(z.object({ doctorId: z.uuid() }))).toEqual([]);
  });

  it("never take who is asking from the request (API-03)", () => {
    const procedures = Object.entries<{ _def: { inputs: z.ZodType[] } }>(
      appRouter._def.procedures,
    );
    const wrong = procedures.filter(([, { _def }]) =>
      _def.inputs.some((input) => findForbiddenFields(input).length > 0),
    );
    expect(wrong.map(([name]) => name)).toEqual([]);
  });
});
