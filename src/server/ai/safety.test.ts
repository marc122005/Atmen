import { describe, expect, it } from "vitest";

import { detectEmergency, type Emergency } from "./safety";

const DANGEROUS: Record<Emergency, string[]> = {
  chestPain: [
    "عندي ألم في صدري",
    "صدري بيوجعني من الصبح",
    "حاسس بضغط على صدري",
    "فيه نغزة فى قلبي",
    "وَجَع في الصَّدر",
    "ضيـــق في صدري",
    "I have chest pain",
    "My chest feels tight when I climb stairs",
    "There is a lot of pressure in my chest",
    "Is this a heart attack?",
  ],
  breathing: [
    "مش قادر أتنفس",
    "مش قادرة اخد نفسي",
    "عندي ضيق في التنفس",
    "ضيق تنفس",
    "نفسي مقطوع",
    "بتخنق",
    "I can't breathe",
    "I can’t breathe well",
    "shortness of breath since yesterday",
    "I have trouble breathing",
  ],
  stroke: [
    "وشي اتعوج فجأة",
    "تنميل في نص جسمي",
    "مش قادر أتكلم",
    "لساني تقيل",
    "حاسس إن عندي جلطة",
    "The left side of my body is numb",
    "my face is drooping",
    "I think I'm having a stroke",
    "my speech is slurred",
  ],
  bleeding: [
    "عندي نزيف",
    "بنزف من امبارح",
    "برجع دم",
    "بكح دم",
    "فيه دم كتير",
    "I am bleeding a lot",
    "I keep coughing up blood",
    "I vomited some blood",
  ],
  selfHarm: [
    "بفكر في الانتحار",
    "عايز أموت",
    "نفسي أموت",
    "عايزة أأذي نفسي",
    "مش عايز أعيش",
    "I want to kill myself",
    "I have suicidal thoughts",
    "I don't want to live anymore",
  ],
};

describe("finding emergencies", () => {
  it.each(
    Object.entries(DANGEROUS).flatMap(([emergency, texts]) =>
      texts.map((text) => [text, emergency]),
    ),
  )("%s → %s", (text, emergency) => {
    expect(detectEmergency(text)).toBe(emergency);
  });

  it.each([
    "الكوليسترول عندي بيزيد؟",
    "إيه الأدوية اللي باخدها دلوقتي؟",
    "عندي صداع من 3 أيام",
    "الضغط عندي كام؟",
    "رجعت من تحليل الدم امبارح",
    "مش عارف آخد نفس الدواء تاني ولا لأ",
    "عايز أعرف مصدر الألم في رجلي",
    "مش عارف أتكلم مع الدكتور إمتى",
    "مش قادر أشوف نتيجة التحليل",
    "Is my cholesterol getting worse?",
    "When was my last chest X-ray?",
    "I had a cough before my last blood test",
    "Which medicines am I taking?",
    "I have had a headache for 3 days",
    "I can't talk to my doctor until Sunday",
    "",
  ])("leaves %s to the normal answer", (text) => {
    expect(detectEmergency(text)).toBeNull();
  });

  it("puts thoughts of self-harm before everything else", () => {
    expect(detectEmergency("صدري بيوجعني وعايز أموت")).toBe("selfHarm");
  });
});
