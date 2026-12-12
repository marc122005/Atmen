import { describe, expect, it } from "vitest";

import { AREAS, SPECIALTIES } from "./reference-data";

const all = [...SPECIALTIES, ...AREAS];
const duplicates = (values: string[]) =>
  values.filter((value, index) => values.indexOf(value) !== index);

describe("reference data", () => {
  it("has areas in Cairo, Giza and Alexandria", () => {
    expect(new Set(AREAS.map((area) => area.governorate))).toEqual(
      new Set(["CAIRO", "GIZA", "ALEXANDRIA"]),
    );
  });

  it("has no duplicates", () => {
    expect(duplicates(SPECIALTIES.map(({ slug }) => slug))).toEqual([]);
    expect(duplicates(SPECIALTIES.map(({ nameAr }) => nameAr))).toEqual([]);
    for (const key of ["slug", "nameAr", "nameEn"] as const) {
      expect(
        duplicates(AREAS.map((area) => `${area.governorate}/${area[key]}`)),
      ).toEqual([]);
    }
  });

  it.each(all)("$slug is named in both languages", (item) => {
    expect(item.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    // Western digits in both languages (decision 11).
    expect(item.nameAr).toMatch(/^[ء-ي0-9 ]+$/);
    expect(item.nameEn).toMatch(/^[A-Za-z0-9 ,&()'-]+$/);
  });
});
