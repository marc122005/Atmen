import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  daysOffSchema,
  doctorFeesFormSchema,
  doctorProfileFormSchema,
  extraHoursSchema,
  workingHoursFormSchema,
  workingHoursSchema,
} from "./doctor";
import { toPounds } from "./money";

const CLINIC = "019e0000-0000-7000-8000-000000000001";
const OTHER_CLINIC = "019e0000-0000-7000-8000-000000000002";

const getIssues = (result: {
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) =>
  result.error?.issues.map(({ path, message }) => [path.join("."), message]);

describe("fees", () => {
  const parse = (inClinic: string, telehealth = "", acceptsVideo = false) =>
    doctorFeesFormSchema.safeParse({ inClinic, telehealth, acceptsVideo });

  it("are typed in pounds and saved in piasters (DATA-04)", () => {
    expect(parse("550").data).toEqual({
      inClinic: 55_000,
      telehealth: null,
      acceptsVideo: false,
    });
    expect(parse("1,200.35").data?.inClinic).toBe(120_035);
    expect(parse("٥٥٠").data?.inClinic).toBe(55_000);
    expect(parse("").data?.inClinic).toBeNull();
    expect(toPounds(55_050)).toBe("550.5");
    expect(toPounds(null)).toBe("");
  });

  it("can't be negative, odd or too high", () => {
    for (const fee of ["-5", "abc", "1.234", "100001"])
      expect(parse(fee).success, fee).toBe(false);
  });

  it("are needed for video visits", () => {
    expect(parse("550", "", true).error?.issues[0]?.path).toEqual([
      "telehealth",
    ]);
    expect(parse("550", "450", true).success).toBe(true);
  });
});

describe("a doctor's profile", () => {
  const profile = {
    title: "",
    yearsExperience: "18",
    specialtyId: CLINIC,
    otherSpecialtyId: null as string | null,
    bioAr: "",
    bioEn: "",
  };
  it("has a number of years, or none", () => {
    const parse = (yearsExperience: string) =>
      doctorProfileFormSchema.safeParse({ ...profile, yearsExperience });
    expect(parse("18").data?.yearsExperience).toBe(18);
    expect(parse("").data?.yearsExperience).toBeNull();
    expect(parse("71").success).toBe(false);
  });
  it("has two different specialties", () => {
    const result = doctorProfileFormSchema.safeParse({
      ...profile,
      otherSpecialtyId: CLINIC,
    });
    expect(result.error?.issues[0]?.path).toEqual(["otherSpecialtyId"]);
  });
});

describe("working hours", () => {
  const row = (changes: object = {}) => ({
    weekday: 1,
    startTime: "17:00",
    endTime: "21:00",
    branchId: CLINIC as string | null,
    ...changes,
  });
  const parse = (...hours: ReturnType<typeof row>[]) =>
    workingHoursSchema.safeParse({ slotMinutes: 30, bufferMinutes: 5, hours });

  it("end after they start. 00:00 is the end of the day", () => {
    expect(parse(row()).success).toBe(true);
    expect(parse(row({ endTime: "00:00" })).success).toBe(true);
    expect(getIssues(parse(row({ endTime: "17:00" })))).toEqual([
      ["hours.0.endTime", "ORDER"],
    ]);
  });

  it("can't be in two clinics at once", () => {
    const other = { branchId: OTHER_CLINIC, startTime: "20:00" };
    expect(getIssues(parse(row(), row(other)))).toEqual([
      ["hours.1.startTime", "OVERLAP"],
    ]);
    expect(parse(row(), row({ ...other, weekday: 2 })).success).toBe(true);
    expect(
      parse(row(), row({ startTime: "21:00", endTime: "00:00" })).success,
    ).toBe(true);
    // The same hours can be for video too.
    expect(parse(row(), row({ branchId: null })).success).toBe(true);
  });

  it("come from a form as texts", () => {
    const result = workingHoursFormSchema.safeParse({
      slotMinutes: "30",
      bufferMinutes: "0",
      hours: [row({ weekday: "1" })],
    });
    expect(result.data).toMatchObject({
      slotMinutes: 30,
      hours: [{ weekday: 1 }],
    });
  });
});

describe("days that are different", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-13T22:30:00Z") });
  });
  afterEach(() => vi.useRealTimers());

  it("start from today in Cairo", () => {
    const parse = (from: string, to = from) =>
      daysOffSchema.safeParse({ type: "TIME_OFF", from, to, reason: "" })
        .success;
    expect(parse("2026-12-13")).toBe(false);
    expect(parse("2026-12-14")).toBe(true);
    expect(parse("2026-12-20", "2026-12-19")).toBe(false);
    expect(parse("2029-01-01")).toBe(false);
  });

  it("can have extra hours until midnight", () => {
    const parse = (startTime: string, endTime: string) =>
      extraHoursSchema.safeParse({
        type: "EXTRA_HOURS",
        date: "2026-12-20",
        startTime,
        endTime,
        branchId: null,
        reason: "",
      }).success;
    expect(parse("20:00", "00:00")).toBe(true);
    expect(parse("20:00", "19:00")).toBe(false);
  });
});
