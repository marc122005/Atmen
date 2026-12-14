import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { appRouter } from "./root";

// Only the list of procedures is needed here, not the database.
vi.mock("~/server/auth", () => ({ auth: {} }));
vi.mock("~/server/lib/clinic-db", () => ({}));
vi.mock("~/server/services/break-glass", () => ({}));
vi.mock("~/server/services/close-account", () => ({}));
vi.mock("~/server/services/data-export", () => ({}));
vi.mock("~/server/services/availability", () => ({}));
vi.mock("~/server/services/booking", () => ({}));
vi.mock("~/server/services/clinic-settings", () => ({}));
vi.mock("~/server/services/clinic-members", () => ({}));
vi.mock("~/server/services/clinic-links", () => ({}));
vi.mock("~/server/services/clinic-calendar", () => ({}));
vi.mock("~/server/services/clinic-finance", () => ({}));
vi.mock("~/server/services/clinic-invoices", () => ({}));
vi.mock("~/server/services/admin-audit", () => ({}));
vi.mock("~/server/services/admin-clinics", () => ({}));
vi.mock("~/server/services/admin-overview", () => ({}));
vi.mock("~/server/services/platform-settings", () => ({}));
vi.mock("~/server/services/admin-users", () => ({}));
vi.mock("~/server/services/admin-verifications", () => ({}));
vi.mock("~/server/services/clinic-overview", () => ({}));
vi.mock("~/server/services/clinic-tasks", () => ({}));
vi.mock("~/server/services/clinic-patients", () => ({}));
vi.mock("~/server/services/clinic-invitations", () => ({}));
vi.mock("~/server/services/visits", () => ({}));
vi.mock("~/server/services/doctor-patients", () => ({}));
vi.mock("~/server/services/doctor-directory", () => ({}));
vi.mock("~/server/services/doctor-profile", () => ({}));
vi.mock("~/server/services/doctor-records", () => ({}));
vi.mock("~/server/services/notifications", () => ({}));
vi.mock("~/server/services/reviews", () => ({}));
vi.mock("~/server/services/doctor-schedule", () => ({}));
vi.mock("~/server/services/emergency-card", () => ({}));
vi.mock("~/server/services/family", () => ({}));
vi.mock("~/server/services/family-access", () => ({}));
vi.mock("~/server/services/file", () => ({}));
vi.mock("~/server/services/medical-record", () => ({}));
vi.mock("~/server/services/patient-home", () => ({}));
vi.mock("~/server/services/patient-profile", () => ({}));
vi.mock("~/server/services/record-correction", () => ({}));
vi.mock("~/server/services/record-export", () => ({}));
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
    // One flat list, with names like "consent.approve". tRPC's type says it is nested.
    const procedures = Object.entries(
      appRouter._def.procedures as unknown as Record<
        string,
        { _def: { inputs: z.ZodType[] } }
      >,
    );
    expect(procedures.map(([name]) => name)).toContain("consent.approve");
    const wrong = procedures.filter(([, { _def }]) =>
      _def.inputs.some((input) => findForbiddenFields(input).length > 0),
    );
    expect(wrong.map(([name]) => name)).toEqual([]);
  });
});
