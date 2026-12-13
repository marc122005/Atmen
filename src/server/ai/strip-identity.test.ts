import { describe, expect, it } from "vitest";

import { createIdentityStripper } from "./strip-identity";

const strip = createIdentityStripper(["سلمى حسن", "Salma El-Hassan", "أحمد"]);

describe("taking out who someone is", () => {
  it.each([
    ["اسمي سلمى حسن", "اسمي [name] [name]"],
    ["الروشتة لسلمي وأحمد", "الروشتة ل[name] و[name]"],
    ["احمد ابني", "[name] ابني"],
    ["سَلمى", "[name]"],
    ["salma's results", "[name]'s results"],
    ["SALMA EL-HASSAN", "[name] EL-[name]"],
  ])("names: %s", (text, expected) => {
    expect(strip(text)).toBe(expected);
  });

  it.each([
    "29203141234567",
    "2 920314 12 34567",
    "٢٩٢٠٣١٤١٢٣٤٥٦٧",
    "99999999999999",
  ])("national ID: %s", (id) => {
    expect(strip(`الرقم ${id}.`)).toBe("الرقم [national ID].");
  });

  it.each([
    "01012345678",
    "010 1234 5678",
    "0101-234-5678",
    "٠١٠١٢٣٤٥٦٧٨",
    "+201012345678",
    "+20 10 1234 5678",
    "00201012345678",
    "201012345678",
    "02 27901234",
    "+44 20 7946 0958",
  ])("phone: %s", (phone) => {
    expect(strip(`Call ${phone}, please`)).toBe("Call [phone], please");
  });

  it("emails and file numbers", () => {
    expect(strip("salma.h@example.test, MRN-2026-08421")).toBe(
      "[email], [file number]",
    );
  });

  it.each([
    "LDL 142 mg/dL, was 128 on 2025-10-21",
    "240 130 95 142 180",
    "01-12-2025 140 mg/dL",
    "Platelets 250000, WBC 7.25",
    "حسنًا، الضغط 120/80",
    "0.0123456789",
  ])("keeps medical facts: %s", (text) => {
    expect(strip(text)).toBe(text.normalize("NFC"));
  });

  it("works without names, and with characters that mean something in a pattern", () => {
    expect(createIdentityStripper([])("Salma")).toBe("Salma");
    expect(createIdentityStripper(["", "(Sal*ma)"])("ask (Sal*ma)")).toBe(
      "ask (Sal*ma)".replace("(Sal*ma)", "[name]"),
    );
  });
});
