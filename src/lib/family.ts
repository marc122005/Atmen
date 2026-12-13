import type { FamilyRelationship, Sex } from "../../generated/prisma/enums";

/** If someone is my parent, I am their child. */
export const INVERSE_RELATIONSHIP = {
  PARENT: "CHILD",
  CHILD: "PARENT",
  SIBLING: "SIBLING",
  SPOUSE: "SPOUSE",
  GRANDPARENT: "GRANDCHILD",
  GRANDCHILD: "GRANDPARENT",
  OTHER: "OTHER",
} as const satisfies Record<FamilyRelationship, FamilyRelationship>;

/** For "son" or "daughter". Someone who is not on Atmen has no known sex. */
export const getRelationshipKey = (
  relationship: FamilyRelationship,
  sex: Sex | null = null,
) => `${relationship}_${sex ?? "ANY"}` as const;

/** An illness can only be inherited from them. */
const BLOOD_RELATIVES: readonly FamilyRelationship[] = [
  "PARENT",
  "CHILD",
  "SIBLING",
  "GRANDPARENT",
  "GRANDCHILD",
];
export const isBloodRelative = (relationship: FamilyRelationship) =>
  BLOOD_RELATIVES.includes(relationship);

/**
 * Common illnesses that run in families, the most serious ones first. They are found by their ICD-10
 * code, or by words in the name: written like `simplify` leaves them.
 */
const HEREDITARY_CONDITIONS = {
  heartDisease: {
    codes: ["I20", "I21", "I22", "I23", "I24", "I25"],
    words: [
      "heart disease",
      "heart attack",
      "coronary",
      "myocardial infarction",
      "امراض القلب",
      "مرض القلب",
      "القلب",
      "جلطه قلبيه",
      "الشريان التاجي",
      "الشرايين التاجيه",
    ],
  },
  breastCancer: {
    codes: ["C50"],
    words: ["breast cancer", "سرطان الثدي", "سرطان ثدي"],
  },
  colonCancer: {
    codes: ["C18", "C19", "C20"],
    words: ["colon cancer", "bowel cancer", "colorectal", "سرطان القولون"],
  },
  diabetes: {
    codes: ["E10", "E11", "E13", "E14"],
    words: ["diabetes", "السكر", "سكر", "السكري"],
  },
  highBloodPressure: {
    codes: ["I10", "I11", "I12", "I13", "I15"],
    words: [
      "hypertension",
      "high blood pressure",
      "ضغط الدم",
      "الضغط",
      "ضغط",
      "ضغط عالي",
    ],
  },
  highCholesterol: {
    codes: ["E78"],
    words: ["cholesterol", "hyperlipidemia", "الكوليسترول", "كوليسترول"],
  },
  thalassemia: {
    codes: ["D56"],
    words: ["thalassemia", "thalassaemia", "ثلاسيميا", "الثلاسيميا"],
  },
  mediterraneanFever: {
    codes: ["M04.1"],
    words: ["mediterranean fever", "fmf", "حمي البحر المتوسط"],
  },
  glaucoma: {
    codes: ["H40"],
    words: ["glaucoma", "جلوكوما", "الجلوكوما", "المياه الزرقا", "مياه زرقا"],
  },
} as const satisfies Record<
  string,
  { codes: readonly string[]; words: readonly string[] }
>;
export type HereditaryCondition = keyof typeof HEREDITARY_CONDITIONS;
const CONDITIONS = Object.keys(HEREDITARY_CONDITIONS) as HereditaryCondition[];

/** Arabic is written in more than one way: with or without the hamza, and "ه" for "ة". */
const simplify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ء/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

type Illness = { name: string; icd10Code: string | null };

export function findCondition({
  name,
  icd10Code,
}: Illness): HereditaryCondition | null {
  const text = ` ${simplify(name)} `;
  return (
    CONDITIONS.find((key) => {
      const { codes, words } = HEREDITARY_CONDITIONS[key];
      return (
        codes.some((code) => icd10Code?.toUpperCase().startsWith(code)) ||
        // Whole words, so "heart" is not found in "heartburn".
        words.some((word) => text.includes(` ${word} `))
      );
    }) ?? null
  );
}

export type Relative = { relationship: FamilyRelationship; sex: Sex | null };

/** Illnesses in the family that the patient could inherit, and who has them. Not a diagnosis. */
export function findFamilyRisks(
  family: (Relative & Illness)[],
  own: Illness[],
) {
  const known = family.flatMap(({ relationship, sex, ...illness }) => {
    const condition = isBloodRelative(relationship) && findCondition(illness);
    return condition ? { condition, relationship, sex } : [];
  });
  const ownConditions = new Set(own.map(findCondition));
  return CONDITIONS.flatMap((condition) => {
    const relatives: Relative[] = [];
    for (const { relationship, sex } of known.filter(
      (row) => row.condition === condition,
    )) {
      const isListed = relatives.some(
        (other) => other.relationship === relationship && other.sex === sex,
      );
      if (!isListed) relatives.push({ relationship, sex });
    }
    return relatives.length
      ? { condition, relatives, isOwn: ownConditions.has(condition) }
      : [];
  });
}
