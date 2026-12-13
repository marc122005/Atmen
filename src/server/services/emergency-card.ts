import "server-only";

import { randomBytes } from "node:crypto";

import { env } from "~/env";
import type { Locale } from "~/i18n/config";
import type { EmergencyCardUpdate } from "~/schemas/emergency-card";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { blindIndex, decrypt, encrypt } from "~/server/lib/encryption";
import { renderWalletCard } from "~/server/pdf/emergency-card";
import { openFamilyFile } from "~/server/services/family-access";
import { notFound } from "~/server/services/medical-record";
import type { AuditAction } from "../../../generated/prisma/enums";

/** 128 random bits: nobody can guess one, and the QR code stays easy to scan. */
const TOKEN_BYTES = 16;
/** The page is src/app/(public)/e/[token]. Printed cards have this address, so it can't change. */
const getCardUrl = (token: string) =>
  new URL(`/e/${token}`, env.BETTER_AUTH_URL).href;

/** Records a patient marked as private are not on the card: everyone who scans it would see them. */
const ON_CARD = { status: "ACTIVE", sensitivity: "NORMAL" } as const;

/** Everything on the card. It checks nothing: who may see it is up to the caller. */
export async function loadCard(where: { userId: string } | { id: string }) {
  const patient = await db.patient.findUnique({
    where,
    select: {
      id: true,
      fullName: true,
      dateOfBirth: true,
      bloodType: true,
      emergencyProfile: {
        select: {
          bloodType: true,
          resuscitationStatus: true,
          organDonor: true,
          baselineConditions: true,
          qrTokenEnc: true,
          verifiedAt: true,
          verifiedByDoctor: { select: { user: { select: { name: true } } } },
        },
      },
      emergencyContacts: {
        orderBy: { priority: "asc" },
        select: { id: true, name: true, relationship: true, phoneEnc: true },
      },
    },
  });
  if (!patient) throw notFound();
  const { id: patientId, emergencyProfile: profile } = patient;
  const [allergies, medicines] = await Promise.all([
    db.medicalRecord.findMany({
      where: {
        patientId,
        ...ON_CARD,
        allergy: {
          isActive: true,
          severity: { in: ["SEVERE", "LIFE_THREATENING"] },
        },
      },
      // The worst first.
      orderBy: [{ allergy: { severity: "desc" } }, { occurredAt: "desc" }],
      select: { id: true, allergy: { select: { allergen: true } } },
    }),
    db.medicalRecord.findMany({
      where: { patientId, ...ON_CARD, medication: { isActive: true } },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        medication: { select: { drugName: true, dose: true, frequency: true } },
      },
    }),
  ]);
  return {
    patientId,
    card: {
      name: patient.fullName,
      dateOfBirth: patient.dateOfBirth,
      allergies: allergies.map(({ id, allergy }) => ({
        id,
        name: allergy!.allergen,
      })),
      medicines: medicines.map(({ id, medication }) => ({
        id,
        name: medication!.drugName,
        dose: medication!.dose,
        frequency: medication!.frequency,
      })),
      /** Null until the patient has saved the card once. */
      profile: profile && {
        bloodType: profile.bloodType,
        resuscitationStatus: profile.resuscitationStatus,
        organDonor: profile.organDonor,
        conditions: profile.baselineConditions,
        url: getCardUrl(decrypt(profile.qrTokenEnc)),
        verified: profile.verifiedByDoctor &&
          profile.verifiedAt && {
            doctorName: profile.verifiedByDoctor.user.name,
            at: profile.verifiedAt,
          },
      },
      /** From their file, to start with. */
      knownBloodType: patient.bloodType,
      contacts: patient.emergencyContacts.map(({ phoneEnc, ...contact }) => ({
        ...contact,
        phone: decrypt(phoneEnc),
      })),
    },
  };
}
export type EmergencyCard = Awaited<ReturnType<typeof loadCard>>["card"];
/** A card that can be shown to others. */
export type FinishedCard = EmergencyCard & {
  profile: NonNullable<EmergencyCard["profile"]>;
};

const logCard = (
  actor: Actor,
  action: AuditAction,
  patientId: string,
  tx?: Parameters<typeof writeAudit>[1],
) =>
  writeAudit(
    {
      ...actor,
      action,
      patientId,
      resourceType: "emergency_card",
      resourceId: patientId,
    },
    tx,
  );

function loadOwnCard({ actorUserId }: Actor) {
  if (!actorUserId) throw notFound();
  return loadCard({ userId: actorUserId });
}

export async function getOwnCard(actor: Actor) {
  const { patientId, card } = await loadOwnCard(actor);
  await logCard(actor, "RECORD_VIEWED", patientId);
  return card;
}

export async function saveOwnCard(
  actor: Actor,
  { contacts, conditions, ...details }: EmergencyCardUpdate,
) {
  const userId = actor.actorUserId;
  if (!userId) throw notFound();
  const profile = { ...details, baselineConditions: conditions || null };

  await db.$transaction(async (tx) => {
    // One save at a time, or two at once would both add their contacts.
    const [patient] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM patients WHERE user_id = ${userId}::uuid FOR UPDATE`;
    if (!patient) throw notFound();
    const patientId = patient.id;
    const old = await tx.emergencyProfile.findUnique({
      where: { patientId },
      select: {
        bloodType: true,
        resuscitationStatus: true,
        organDonor: true,
        baselineConditions: true,
      },
    });
    if (old) {
      const isChanged = (Object.keys(old) as (keyof typeof old)[]).some(
        (key) => old[key] !== profile[key],
      );
      await tx.emergencyProfile.update({
        where: { patientId },
        data: {
          ...profile,
          // The doctor checked what was there before.
          ...(isChanged && { verifiedByDoctorId: null, verifiedAt: null }),
        },
        select: { patientId: true },
      });
    } else {
      const token = randomBytes(TOKEN_BYTES).toString("base64url");
      await tx.emergencyProfile.create({
        data: {
          patientId,
          ...profile,
          qrTokenHash: blindIndex(token),
          qrTokenEnc: encrypt(token),
        },
        select: { patientId: true },
      });
    }
    await tx.emergencyContact.deleteMany({ where: { patientId } });
    await tx.emergencyContact.createMany({
      data: contacts.map(({ phone, ...contact }, priority) => ({
        ...contact,
        patientId,
        phoneEnc: encrypt(phone),
        priority,
      })),
    });
    await logCard(
      actor,
      old ? "RECORD_AMENDED" : "RECORD_CREATED",
      patientId,
      tx,
    );
  });
}

async function loadFinishedCard(actor: Actor) {
  const { patientId, card } = await loadOwnCard(actor);
  const { profile } = card;
  if (!profile) throw notFound();
  return { patientId, card: { ...card, profile } };
}

/** For a relative who may see the file. Null when the patient never made a card. Each time is in the log. */
export async function getFamilyCard(actor: Actor, patientId: string) {
  await openFamilyFile(actor, patientId, "VIEW");
  const { card } = await loadCard({ id: patientId });
  if (!card.profile) return null;
  await logCard(actor, "RECORD_VIEWED", patientId);
  const { allergies, medicines, contacts } = card;
  // Not the link in the QR code: that is for the patient to hand out.
  const { url: _, ...profile } = card.profile;
  return { allergies, medicines, contacts, profile };
}

/** The browser prints the page after this: printing is in the audit log too (AUDIT-01). */
export async function startPrinting(actor: Actor) {
  const { patientId } = await loadFinishedCard(actor);
  await logCard(actor, "RECORD_EXPORTED", patientId);
}

/** The card in the size of a bank card, front and back (UI-14). */
export async function getWalletCard(actor: Actor, locale: Locale) {
  const { patientId, card } = await loadFinishedCard(actor);
  const pdf = await renderWalletCard(card, locale);
  // If this throws, nobody gets the file (AUDIT-01).
  await logCard(actor, "RECORD_EXPORTED", patientId);
  return { pdf: pdf.toString("base64") };
}
