import { describe, expect, it } from "vitest";

import { codeSchema, resetPasswordSchema, signUpSchema } from "./auth";

const account = {
  name: " Test Person ",
  email: "person@example.test",
  password: "correct horse",
  agreesToTerms: true,
};
const patient = {
  ...account,
  accountType: "PATIENT",
  nationalId: "29203141234567",
  phone: "01002219044",
  dateOfBirth: "1992-03-14",
};
const doctor = {
  ...account,
  accountType: "DOCTOR",
  specialtyId: "0198c5a0-0000-7000-8000-000000000001",
  licenseNumber: "١٢٣",
  licenseFile: "ticket",
};

describe("signUpSchema", () => {
  it("cleans what people type and drops other fields", () => {
    expect(signUpSchema.parse({ ...doctor, role: "ADMIN" })).toEqual({
      ...doctor,
      name: "Test Person",
      licenseNumber: "123",
      licenseFile: "ticket",
    });
  });

  it.each([
    { name: " " },
    { email: "person" },
    { password: "short" },
    { password: "x".repeat(129) },
    { agreesToTerms: false },
    { nationalId: "123" },
    { phone: "123" },
    { dateOfBirth: "2999-01-01" },
    { dateOfBirth: "1899-12-31" },
    { dateOfBirth: "2000-02-30" },
    { accountType: "ADMIN" },
    { accountType: "DOCTOR" },
    { accountType: "CLINIC" },
  ])("refuses %j", (change) => {
    expect(signUpSchema.safeParse(patient).success).toBe(true);
    expect(signUpSchema.safeParse({ ...patient, ...change }).success).toBe(
      false,
    );
  });
});

describe("codeSchema", () => {
  it("accepts six digits, also Arabic ones", () => {
    expect(codeSchema.parse({ code: "١٢٣456" })).toEqual({ code: "123456" });
    expect(codeSchema.safeParse({ code: "12345" }).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("shows a mistake in the second password there", () => {
    const { error } = resetPasswordSchema.safeParse({
      password: "correct horse",
      confirmPassword: "something else",
    });
    expect(error?.issues.map(({ path }) => path)).toEqual([
      ["confirmPassword"],
    ]);
  });
});
