import type { LabFlag } from "../../generated/prisma/enums";

/** Building blocks for made-up people. Nobody here is real (PRIV-08). */
export const MALE_NAMES = [
  "محمد",
  "أحمد",
  "محمود",
  "مصطفى",
  "كريم",
  "يوسف",
  "طارق",
  "عمرو",
  "مينا",
  "جورج",
];
export const FEMALE_NAMES = [
  "سلمى",
  "منى",
  "نادية",
  "هبة",
  "ياسمين",
  "دينا",
  "مريم",
  "آية",
  "مارينا",
  "إيمان",
];
export const FAMILY_NAMES = [
  "حسن",
  "إبراهيم",
  "منصور",
  "السيد",
  "عبد الرحمن",
  "فؤاد",
  "شوقي",
  "جرجس",
  "الشناوي",
  "عثمان",
];

export const DOCTOR_SPECIALTIES = [
  "cardiology",
  "dermatology",
  "dentistry",
  "pediatrics",
  "orthopedics",
  "ophthalmology",
  "internal-medicine",
  "obstetrics-gynecology",
  "family-medicine",
  "general-practice",
];

/** Two clinics, with a branch in each of these areas. The first one is the main branch. */
export const CLINICS = [
  {
    nameAr: "مركز أطمن التجريبي",
    nameEn: "Atmen Demo Center",
    areas: ["maadi", "nasr-city"],
  },
  {
    nameAr: "عيادات النيل التجريبية",
    nameEn: "Nile Demo Clinics",
    areas: ["dokki", "smouha"],
  },
];

type Case = {
  diagnosis: { ar: string; icd10: string };
  lab: {
    title: string;
    test: string;
    value: number;
    unit: string;
    low: number;
    high: number;
    flag: LabFlag;
  };
  drug: { name: string; dose: string; frequency: string };
};

export const CASES: Case[] = [
  {
    diagnosis: { ar: "سكر من النوع الثاني", icd10: "E11" },
    lab: {
      title: "سكر تراكمي",
      test: "HbA1c",
      value: 7.4,
      unit: "%",
      low: 4,
      high: 5.6,
      flag: "HIGH",
    },
    drug: { name: "Metformin", dose: "500 mg", frequency: "مرتين يومياً" },
  },
  {
    diagnosis: { ar: "ارتفاع الكوليسترول", icd10: "E78" },
    lab: {
      title: "دهون الدم",
      test: "LDL",
      value: 162,
      unit: "mg/dL",
      low: 0,
      high: 130,
      flag: "HIGH",
    },
    drug: { name: "Atorvastatin", dose: "20 mg", frequency: "مرة مساءً" },
  },
  {
    diagnosis: { ar: "أنيميا نقص الحديد", icd10: "D50" },
    lab: {
      title: "صورة دم",
      test: "Hemoglobin",
      value: 10.1,
      unit: "g/dL",
      low: 12,
      high: 16,
      flag: "LOW",
    },
    drug: { name: "Ferrous sulfate", dose: "200 mg", frequency: "مرة يومياً" },
  },
];
