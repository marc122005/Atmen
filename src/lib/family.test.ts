import { describe, expect, it } from "vitest";

import { findCondition, findFamilyRisks } from "./family";

const illness = (name: string, icd10Code: string | null = null) => ({
  name,
  icd10Code,
});

describe("findCondition", () => {
  it.each([
    ["Type 2 diabetes", "diabetes"],
    ["السكر", "diabetes"],
    ["سكر من النوع الثاني", "diabetes"],
    ["High blood pressure", "highBloodPressure"],
    ["الضغط", "highBloodPressure"],
    ["أمراض القلب", "heartDisease"],
    ["جلطة قلبية", "heartDisease"],
    ["المياه الزرقاء", "glaucoma"],
    ["حُمّى البحر المتوسط", "mediterraneanFever"],
  ])("finds %s", (name, condition) => {
    expect(findCondition(illness(name))).toBe(condition);
  });

  it("finds an illness by its code, whatever it is called", () => {
    expect(findCondition(illness("T2DM", "E11.9"))).toBe("diabetes");
  });

  it.each(["Heartburn", "Broken arm", "عسكري", ""])(
    "doesn't find %s",
    (name) => {
      expect(findCondition(illness(name))).toBeNull();
    },
  );
});

describe("findFamilyRisks", () => {
  it("only counts blood relatives, each kind once", () => {
    const risks = findFamilyRisks(
      [
        { relationship: "SPOUSE", sex: "MALE", ...illness("Glaucoma") },
        { relationship: "PARENT", sex: null, ...illness("السكر") },
        { relationship: "PARENT", sex: null, ...illness("Diabetes") },
        { relationship: "SIBLING", sex: "FEMALE", ...illness("Diabetes") },
        { relationship: "PARENT", sex: "MALE", ...illness("Heart disease") },
        { relationship: "PARENT", sex: "MALE", ...illness("Broken arm") },
      ],
      [illness("Type 2 diabetes")],
    );
    expect(risks).toEqual([
      {
        condition: "heartDisease",
        relatives: [{ relationship: "PARENT", sex: "MALE" }],
        isOwn: false,
      },
      {
        condition: "diabetes",
        relatives: [
          { relationship: "PARENT", sex: null },
          { relationship: "SIBLING", sex: "FEMALE" },
        ],
        isOwn: true,
      },
    ]);
  });
});
