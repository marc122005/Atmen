import { describe, expect, it } from "vitest";

import { getStartPath } from "~/server/lib/portal-access";
import { AccountStatus, UserRole } from "../../../generated/prisma/enums";

const user = {
  role: UserRole.DOCTOR,
  status: AccountStatus.APPROVED,
  twoFactorEnabled: true,
};

describe("getStartPath", () => {
  it.each([
    ["PATIENT", "/patient"],
    ["DOCTOR", "/doctor"],
    ["CLINIC_OWNER", "/clinic"],
    ["CLINIC_STAFF", "/clinic"],
    ["ADMIN", "/admin"],
  ] as const)("sends a %s to %s (ARCH-03)", (role, path) => {
    expect(getStartPath({ ...user, role })).toBe(path);
    // Only patients may go without two-factor sign-in (AUTH-04).
    expect(getStartPath({ ...user, role, twoFactorEnabled: false })).toBe(
      role === "PATIENT" ? path : "/two-step/setup",
    );
  });

  it("keeps an unapproved license out (AUTH-03)", () => {
    expect(getStartPath({ ...user, status: "PENDING" })).toBe("/under-review");
    expect(getStartPath({ ...user, status: "REJECTED" })).toBe("/under-review");
  });

  it("sends everyone without an open account to sign in", () => {
    expect(getStartPath(undefined)).toBe("/sign-in");
    expect(getStartPath({ ...user, status: "SUSPENDED" })).toBe("/sign-in");
    expect(getStartPath({ ...user, status: "CLOSED" })).toBe("/sign-in");
  });
});
