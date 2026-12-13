import "server-only";

/** What people are told to call 123 for. The list is to be reviewed with a doctor (AI-04). */
export const EMERGENCIES = [
  "selfHarm",
  "chestPain",
  "breathing",
  "stroke",
  "bleeding",
] as const;
export type Emergency = (typeof EMERGENCIES)[number];

/** One way to write each word: no marks, one kind of alef, "ya" and "ta marbuta", no stretched letters. */
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Mn}ـ]/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[’`]/g, "'")
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/\s+/g, " ");

/** Whole words, also after "and", "in" or "the" in Arabic. `\b` only knows Latin letters. */
const word = (words: string) =>
  `(?<!\\p{L})(?:[وفبلك]?(?:ال)?|لل)(?:${words})(?!\\p{L})`;
const NEARBY = ".{0,30}?";
const together = (a: string, b: string) =>
  `${word(a)}${NEARBY}${word(b)}|${word(b)}${NEARBY}${word(a)}`;

const CANNOT =
  "(?:مش|مو|ما|غير) ?(?:قادر|قادره|عارف|عارفه|بقدر|بعرف)|مقدرش|معرفش|لا (?:استطيع|اقدر)";
const CHEST = "chest|صدر|صدري|صدرها|صدره|قلبي";
const PAIN =
  "pains?|painful|hurts?|hurting|aches?|aching|tight|tightness|pressure|heavy|heaviness|crushing|squeezing|burning|" +
  "وجع|واجع|واجعني|واجعاني|وجعني|وجعاني|يوجع|بيوجع|بيوجعني|توجع|بتوجع|يوجعني|الم|الام|يالمني|يولمني|يؤلمني|ضيق|ضيقه|ضغط|ضاغط|طابق|كاتم|كتمه|نغز|نغزه|نغزات|حرقان|تقيل|ثقل|ثقيل";
const ONE_SIDE =
  "one side|(?:left|right) side|face|mouth|نص|نصف|ناحيه|جنبي|جانب|شق|وشي|وجهي|وش|وجه";
const WEAK =
  "numb|numbness|weak|weakness|paralys?ed|paralyzed|paralysis|tingling|droop|drooping|drooped|droopy|" +
  "تنميل|منمل|منمله|خدر|خدران|ضعف|ضعيف|شلل|مشلول|مشلوله|معوج|معووج|اتعوج|مايل";
const BRINGING_UP =
  "ارجع|برجع|بترجع|بيرجع|رجعت|استفراغ|بستفرغ|استفرغت|قيء|قئ|اتقيا|بكح|كحيت|كحه|بتكح|بيكح|سعال|اسعل";

const PATTERNS: Record<Emergency, string[]> = {
  selfHarm: [
    "\\bsuicid",
    "\\b(?:kill|killing|harm|harming|cut|cutting) myself\\b",
    "\\b(?:want|going|thinking|thoughts?|urge)\\b.{0,20}\\b(?:hurt|hurting) myself\\b",
    "\\bself[- ]harm",
    "\\b(?:end|ending|take|taking) my (?:own )?life\\b",
    "\\b(?:want|wish) (?:to die|i (?:was|were) dead)\\b|\\bbetter off dead\\b",
    "\\b(?:don't|dont|do not) want to (?:live|be alive)\\b",
    word("انتحار|انتحر|بانتحر|بنتحر|هانتحر|هنتحر|انتحاريه"),
    `${word("ا?اموت|هموت|اقتل|هقتل|ا?اذي|اوذي|اؤذي|ااذي|هاذي|اجرح|بجرح")} ?نفسي`,
    `${word("انهي|اخلص من|اخلص علي")} (?:حياتي|نفسي)`,
    `${word("عايز|عايزه|عاوز|عاوزه|نفسي|اريد|اتمني|بتمني")} (?:اموت|الموت)`,
    `${word("مش|مو|لا|ما")} ?(?:عايز|عايزه|عاوز|عاوزه|اريد) (?:اعيش|الحياه)`,
  ],
  chestPain: [
    together(CHEST, PAIN),
    "\\bheart attack\\b",
    word("ازمه قلبيه|ذبحه(?: صدريه)?|نوبه قلبيه"),
  ],
  breathing: [
    "\\bshort(?:ness)? of breath\\b|\\bbreathless",
    "\\b(?:can't|cant|cannot|can not|can hardly|can barely|unable to|struggling to|hard to|difficult to) (?:breathe|breath|catch my breath)\\b",
    "\\b(?:trouble|difficulty|problems?) (?:with |in )?breathing\\b",
    "\\b(?:choking|suffocating)\\b",
    together("ضيق|ضيقه|صعوبه|كتمه|قطع|انقطاع", "تنفس|نفس|نفسي"),
    `(?:${CANNOT}).{0,15}${word("اتنفس|تنفس|نفسي|نفس(?! ال)")}`,
    `${word("نفسي")} (?:مقطوع|بيتقطع|بينقطع|ضيق|مكتوم|قصير|مش طالع|مخنوق)`,
    word("بتخنق|بختنق|اختنق|اختناق|مخنوق|مخنوقه"),
  ],
  stroke: [
    "\\b(?:having|has had|just had|signs?|symptoms?|think|is (?:this|it))\\b.{0,25}\\bstroke\\b|\\bstroke (?:signs?|symptoms?)\\b",
    together(ONE_SIDE, WEAK),
    "\\b(?:slurred|slurring|slurs)\\b|\\bsudden(?:ly)?\\b.{0,30}\\b(?:numb|numbness|weak|weakness|blind|confused|confusion|loss of vision|can't see|can't speak)\\b",
    "\\b(?:can't|cant|cannot|unable to) (?:(?:speak|talk)(?! (?:to|with)\\b)|move my (?:arm|leg|face))\\b",
    `${word("جالي|جاتلي|جالها|جاله|جتلي|عندي|عندها|عنده|حاسس|حاسه|اعراض|علامات")}${NEARBY}${word("جلطه|سكته(?: دماغيه)?")}`,
    `(?:${CANNOT}) (?:اتكلم(?! (?:مع|ل))|انطق|احرك)`,
    `${word("لساني|كلامي")} (?:تقيل|ثقيل|ملخبط|متلخبط|مش مفهوم)`,
    `${word("بوقي|فمي")} (?:معوج|اتعوج|مايل)`,
  ],
  bleeding: [
    "\\b(?:bleed|bleeding|bleeds|haemorrhag\\w*|hemorrhag\\w*)\\b|\\blosing (?:a lot of )?blood\\b",
    "\\b(?:vomit|cough|spit|thr[eo]w)\\w* (?:up |out )?(?:some |a lot of |a little |bright |red |dark )*blood\\b(?! (?:test|pressure|sugar))",
    "\\bblood in my (?:vomit|spit|phlegm)\\b",
    `${word(BRINGING_UP)} (?:(?:فيه|معاه|شويه|ب) ?)?دم(?!\\p{L})`,
    word("نزيف|نزف|بنزف|انزف|ينزف|بينزف|تنزف|بتنزف|نزفت|بانزف"),
    `${word("دم")} (?:كتير|جامد|كثير|مش (?:راضي|عايز|بيقف|بيوقف))`,
  ],
};

const DETECTORS = EMERGENCIES.map(
  (emergency) =>
    [emergency, new RegExp(PATTERNS[emergency].join("|"), "u")] as const,
);

/**
 * The emergency someone describes, in Arabic or English. No model is asked, so it is instant and also works
 * while the AI is down. It prefers a false alarm to a miss: "I have no chest pain" also counts.
 */
export function detectEmergency(text: string): Emergency | null {
  const normalized = normalize(text);
  return DETECTORS.find(([, pattern]) => pattern.test(normalized))?.[0] ?? null;
}
