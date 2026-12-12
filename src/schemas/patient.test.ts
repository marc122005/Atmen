import { describe, expect, it } from "vitest";

import { nationalIdSchema, phoneSchema } from "./patient";

describe("nationalIdSchema", () => {
  it("accepts 14 digits, however they are typed", () => {
    for (const typed of [
      "29203141234567",
      " 2920314 1234567 ",
      "٢٩٢٠٣١٤١٢٣٤٥٦٧",
    ])
      expect(nationalIdSchema.parse(typed)).toBe("29203141234567");
  });

  it("rejects anything else", () => {
    for (const typed of [
      "",
      "2920314123456",
      "292031412345678",
      "2920314123456x",
    ])
      expect(nationalIdSchema.safeParse(typed).success).toBe(false);
  });
});

describe("phoneSchema", () => {
  it("gives every way of typing one number the same form", () => {
    for (const typed of [
      "01002219044",
      "+20 100 221 9044",
      "0020-100-221-9044",
      "201002219044",
      "٠١٠٠٢٢١٩٠٤٤",
    ])
      expect(phoneSchema.parse(typed)).toBe("+201002219044");
  });

  it("rejects what is not an Egyptian mobile number", () => {
    for (const typed of [
      "",
      "0100221904",
      "010022190444",
      "01302219044",
      "0227350000",
    ])
      expect(phoneSchema.safeParse(typed).success).toBe(false);
  });
});
