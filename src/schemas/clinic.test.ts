import { describe, expect, it } from "vitest";

import {
  clinicContactSchema,
  openDaysSchema,
  openingHoursFormSchema,
  serviceFormSchema,
} from "./clinic";

describe("a clinic's phone", () => {
  const isValid = (phone: string) =>
    clinicContactSchema.safeParse({ phone, email: "", logoFileId: "" }).success;

  it.each(["", "16000", "+20 2 2418 7700", "02-24187700", "٠١٠٠٢٢١٩٠٤٤"])(
    "can be “%s”",
    (phone) => expect(isValid(phone)).toBe(true),
  );
  it.each(["12", "call us", "+", "0".repeat(30)])("can't be “%s”", (phone) =>
    expect(isValid(phone)).toBe(false),
  );
});

describe("opening hours", () => {
  const day = { weekday: 6, startTime: "09:00", endTime: "21:00" };

  it("can end at midnight, but not before they start", () => {
    const isValid = (endTime: string) =>
      openDaysSchema.safeParse([{ ...day, endTime }]).success;
    expect(isValid("00:00")).toBe(true);
    expect(isValid("09:00")).toBe(false);
    expect(isValid("08:00")).toBe(false);
  });

  it("have each day once", () => {
    expect(openDaysSchema.safeParse([day, day]).success).toBe(false);
  });

  it("leave out closed days, whatever their hours are", () => {
    const closed = { weekday: 5, isOpen: false, startTime: "", endTime: "" };
    const open = { ...day, isOpen: true };
    expect(openingHoursFormSchema.parse({ days: [open, closed] })).toEqual([
      day,
    ]);
    const { error } = openingHoursFormSchema.safeParse({
      days: [closed, { ...open, endTime: "" }],
    });
    expect(error?.issues[0]?.path).toEqual(["days", 1, "endTime"]);
  });
});

describe("a service", () => {
  const form = {
    nameAr: "كشف",
    nameEn: "Visit",
    pricePiasters: "٥٥٠.٥",
    durationMinutes: "٣٠",
    visitType: null,
    isActive: true,
  };

  it("has a price in piasters (DATA-04) and a length in minutes", () => {
    expect(serviceFormSchema.parse(form)).toMatchObject({
      pricePiasters: 55_050,
      durationMinutes: 30,
    });
  });

  it.each([
    { pricePiasters: "" },
    { durationMinutes: "" },
    { durationMinutes: "2" },
  ])("needs both: %o", (change) =>
    expect(serviceFormSchema.safeParse({ ...form, ...change }).success).toBe(
      false,
    ),
  );
});
