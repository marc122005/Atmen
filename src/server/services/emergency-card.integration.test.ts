import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "~/env";
import type { EmergencyCardUpdate } from "~/schemas/emergency-card";
import { newRecordSchema } from "~/schemas/medical-record";
import { db } from "~/server/db";
import * as audit from "~/server/lib/audit";
import { blindIndex } from "~/server/lib/encryption";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { AllergySeverity } from "../../../generated/prisma/enums";

import {
  getOwnCard,
  getWalletCard,
  saveOwnCard,
  startPrinting,
} from "./emergency-card";
import { addRecord } from "./medical-record";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

const NOT_FOUND = { code: "NOT_FOUND" };
const DETAILS: EmergencyCardUpdate = {
  bloodType: "O_POS",
  resuscitationStatus: "FULL_CODE",
  organDonor: true,
  conditions: "High cholesterol",
  contacts: [
    { name: "Ahmed", relationship: "Husband", phone: "+201002219044" },
    { name: "منى", relationship: "والدتي", phone: "+201225401187" },
  ],
};

let patient: Awaited<ReturnType<typeof createTestPatient>>;
beforeEach(async () => {
  patient = await createTestPatient("patient");
});

const addAllergy = (title: string, severity: AllergySeverity) =>
  addRecord(patient.actor, {
    record: newRecordSchema.parse({
      type: "ALLERGY",
      title,
      date: "2026-03-10",
      details: "",
      fileIds: [],
      category: "DRUG",
      severity,
      reaction: "",
    }),
  });
const addMedicine = (title: string, isActive = true) =>
  addRecord(patient.actor, {
    record: newRecordSchema.parse({
      type: "MEDICATION",
      title,
      date: "2026-03-10",
      details: "",
      fileIds: [],
      dose: "20 mg",
      frequency: "nightly",
      isActive,
    }),
  });
const getCardLog = () =>
  db.auditLog.findMany({
    where: { resourceType: "emergency_card" },
    orderBy: { createdAt: "asc" },
    select: { action: true, patientId: true, metadata: true },
  });

describe("the emergency card", () => {
  it("is empty until it is saved, then shows everything", async () => {
    expect(await getOwnCard(patient.actor)).toMatchObject({
      profile: null,
      contacts: [],
    });
    await addAllergy("Penicillin", "SEVERE");
    await addMedicine("Atorvastatin");
    await saveOwnCard(patient.actor, DETAILS);

    expect(await getOwnCard(patient.actor)).toMatchObject({
      name: "patient",
      allergies: [{ name: "Penicillin" }],
      medicines: [
        { name: "Atorvastatin", dose: "20 mg", frequency: "nightly" },
      ],
      profile: {
        bloodType: "O_POS",
        resuscitationStatus: "FULL_CODE",
        organDonor: true,
        conditions: "High cholesterol",
        verified: null,
      },
      contacts: DETAILS.contacts,
    });
    expect((await getCardLog()).map(({ action }) => action)).toEqual([
      "RECORD_VIEWED",
      "RECORD_CREATED",
      "RECORD_VIEWED",
    ]);
  });

  it("only has severe allergies, medicines taken now, and nothing private", async () => {
    await addAllergy("Dust", "MILD");
    await addAllergy("Penicillin", "SEVERE");
    await addAllergy("Peanuts", "LIFE_THREATENING");
    await addMedicine("Old", false);
    await db.medicalRecord.create({
      data: {
        patientId: patient.patientId,
        createdById: patient.userId,
        type: "MEDICATION",
        scope: "MEDICATIONS",
        source: "PATIENT_UPLOAD",
        sensitivity: "RESTRICTED",
        title: "Private",
        occurredAt: new Date(),
        medication: { create: { drugName: "Private" } },
      },
    });
    const { allergies, medicines } = await getOwnCard(patient.actor);
    // The most dangerous first.
    expect(allergies.map(({ name }) => name)).toEqual([
      "Peanuts",
      "Penicillin",
    ]);
    expect(medicines).toEqual([]);
  });

  it("has a QR code with only a random token, which stays the same (PRIV-05)", async () => {
    await saveOwnCard(patient.actor, DETAILS);
    const url = (await getOwnCard(patient.actor)).profile!.url;
    const token = /\/e\/([\w-]{22})$/.exec(url)?.[1];
    expect(url).toBe(`${new URL(env.BETTER_AUTH_URL).origin}/e/${token}`);

    // Found by its hash. The token itself is nowhere to read in the database.
    const row = await db.emergencyProfile.findUniqueOrThrow({
      where: { qrTokenHash: blindIndex(token!) },
    });
    expect(row.patientId).toBe(patient.patientId);
    expect(JSON.stringify(row)).not.toContain(token);

    // Cards that are printed already must keep working.
    await saveOwnCard(patient.actor, { ...DETAILS, bloodType: "A_NEG" });
    expect((await getOwnCard(patient.actor)).profile?.url).toBe(url);

    const other = await createTestPatient("other");
    await saveOwnCard(other.actor, DETAILS);
    expect((await getOwnCard(other.actor)).profile?.url).not.toBe(url);
  });

  it("keeps phone numbers encrypted, and replaces the contacts", async () => {
    await Promise.all([
      saveOwnCard(patient.actor, DETAILS),
      saveOwnCard(patient.actor, DETAILS),
    ]);
    const rows = await db.emergencyContact.findMany();
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain("1002219044");

    const [, second] = DETAILS.contacts;
    await saveOwnCard(patient.actor, { ...DETAILS, contacts: [second!] });
    expect((await getOwnCard(patient.actor)).contacts).toMatchObject([second]);
  });

  it("loses the doctor's check when what they checked changes", async () => {
    await saveOwnCard(patient.actor, DETAILS);
    const { doctorId } = await createTestDoctor("doctor");
    await db.emergencyProfile.update({
      where: { patientId: patient.patientId },
      data: { verifiedByDoctorId: doctorId, verifiedAt: new Date() },
    });
    const getCheck = async () =>
      (await getOwnCard(patient.actor)).profile?.verified;

    await saveOwnCard(patient.actor, { ...DETAILS, contacts: [] });
    expect(await getCheck()).toMatchObject({ doctorName: "doctor" });
    await saveOwnCard(patient.actor, { ...DETAILS, bloodType: "B_POS" });
    expect(await getCheck()).toBeNull();
  });

  it("is only for patients, and changes nothing without the audit log", async () => {
    const { actor } = await createTestDoctor("doctor");
    await expect(getOwnCard(actor)).rejects.toMatchObject(NOT_FOUND);
    await expect(saveOwnCard(actor, DETAILS)).rejects.toMatchObject(NOT_FOUND);

    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(saveOwnCard(patient.actor, DETAILS)).rejects.toThrow("failed");
    expect(await db.emergencyProfile.count()).toBe(0);
    expect(await db.emergencyContact.count()).toBe(0);
  });
});

describe("printing the card (UI-14, AUDIT-01)", () => {
  it("makes a PDF of two sides, in both languages", async () => {
    // More than fits.
    for (const name of ["Penicillin", "بنسلين", "Latex", "Peanuts", "Aspirin"])
      await addAllergy(name.repeat(6), "SEVERE");
    for (let count = 0; count < 6; count++) await addMedicine("أتورفاستاتين");
    await saveOwnCard(patient.actor, {
      ...DETAILS,
      conditions: "High blood pressure ".repeat(25).trim(),
      contacts: Array.from({ length: 5 }, () => DETAILS.contacts[1]!),
    });
    for (const locale of ["ar", "en"] as const) {
      const { pdf } = await getWalletCard(patient.actor, locale);
      const content = Buffer.from(pdf, "base64").toString("latin1");
      expect(content.startsWith("%PDF-")).toBe(true);
      expect(content.match(/\/Type \/Page\b/g)).toHaveLength(2);
      // 85.6 × 54 mm, however much is on it. A side grows when its text doesn't fit.
      const sizes = [
        ...content.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g),
      ];
      expect(
        sizes.map(([, width, height]) => [
          Math.round(Number(width)),
          Math.round(Number(height)),
        ]),
      ).toEqual([
        [243, 153],
        [243, 153],
      ]);
    }
    await startPrinting(patient.actor);
    const log = await getCardLog();
    expect(
      log.filter(({ action }) => action === "RECORD_EXPORTED"),
    ).toHaveLength(3);
  });

  it("needs a saved card, and the audit log", async () => {
    await expect(getWalletCard(patient.actor, "ar")).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(startPrinting(patient.actor)).rejects.toMatchObject(NOT_FOUND);
    await saveOwnCard(patient.actor, DETAILS);
    vi.spyOn(audit, "writeAudit").mockRejectedValueOnce(new Error("failed"));
    await expect(getWalletCard(patient.actor, "ar")).rejects.toThrow("failed");
  });
});
