import { expect, it } from "vitest";

import { getDirection } from "./text-direction";

it("is read in the direction of its first letter", () => {
  expect(getDirection("2 مارس 2019")).toBe("rtl");
  expect(getDirection("Penicillin حساسية")).toBe("ltr");
  expect(getDirection("4–5.7")).toBe("ltr");
});
