import { describe, expect, it } from "vitest";

import { getFirstName } from "./initials";

describe("getFirstName", () => {
  it("is the first word, or two when the first one isn't a name alone", () => {
    expect(getFirstName("Salma Hassan")).toBe("Salma");
    expect(getFirstName("عبد الرحمن علي")).toBe("عبد الرحمن");
    expect(getFirstName("Abdel Rahman Ali")).toBe("Abdel Rahman");
    expect(getFirstName("سلمى")).toBe("سلمى");
  });
});
