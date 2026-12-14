import "server-only";

import { TRPCError } from "@trpc/server";

import {
  findCondition,
  findFamilyRisks,
  INVERSE_RELATIONSHIP,
  isBloodRelative,
} from "~/lib/family";
import {
  FAMILY_SCOPES,
  type FamilyAccess,
  type FamilyInvitation,
  type InvitationAnswer,
  type NewDependent,
  type NewFamilyHistory,
} from "~/schemas/family";
import { db } from "~/server/db";
import { type Actor, type Transaction, writeAudit } from "~/server/lib/audit";
import { takeAttempt } from "~/server/lib/ratelimit";
import { notFound } from "~/server/services/medical-record";
import { createMrn } from "~/server/services/sign-up";
import { notify } from "~/server/services/notifications";
import type { Prisma } from "../../../generated/prisma/client";
import type { ProxyAccess, RecordScope } from "../../../generated/prisma/enums";

/**
 * A family link has two directions, each with its own row: `patientId` is whose file it is about, and
 * the relative may do with that file what `proxyAccess` says. So everyone decides about their own file.
 * Being linked gives no access by itself. Opening a file through a link is in family-access.ts.
 */

const noAccess = () => ({
  proxyAccess: "NONE" as const,
  proxyScopes: [] as RecordScope[],
});

async function getOwnPatient({ actorUserId }: Actor) {
  if (!actorUserId) throw notFound();
  const patient = await db.patient.findUnique({
    where: { userId: actorUserId },
    select: { id: true, fullName: true, dateOfBirth: true, bloodType: true },
  });
  if (!patient) throw notFound();
  return { ...patient, userId: actorUserId };
}

const PERSON = {
  select: {
    id: true,
    userId: true,
    fullName: true,
    sex: true,
    dateOfBirth: true,
    bloodType: true,
  },
} as const satisfies Prisma.PatientDefaultArgs;

const LINK = {
  relationship: true,
  proxyAccess: true,
  proxyScopes: true,
} as const;

type Access = { access: ProxyAccess; scopes: RecordScope[] };
const toAccess = (link?: {
  proxyAccess: ProxyAccess;
  proxyScopes: RecordScope[];
}): Access => ({
  access: link?.proxyAccess ?? "NONE",
  scopes: link?.proxyScopes ?? [],
});

/** Everyone linked to a patient, once each, with what both sides share. */
async function listMembers(patientId: string) {
  const [mine, theirs] = await Promise.all([
    db.familyLink.findMany({
      where: { patientId, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { ...LINK, relative: PERSON },
    }),
    db.familyLink.findMany({
      where: { relativePatientId: patientId, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { ...LINK, patient: PERSON },
    }),
  ]);
  const people = new Map(
    [
      ...mine.map(({ relative }) => relative),
      ...theirs.map(({ patient }) => patient),
    ].map((person) => [person.id, person]),
  );
  return [...people.values()].map((person) => {
    const own = mine.find(({ relative }) => relative.id === person.id);
    const other = theirs.find(({ patient }) => patient.id === person.id);
    const isDependent = person.userId === null;
    return {
      patientId: person.id,
      name: person.fullName,
      sex: person.sex,
      /** What they are to the patient. */
      relationship: own
        ? own.relationship
        : INVERSE_RELATIONSHIP[other!.relationship],
      /** Without an account, so the patient looks after their file. */
      isDependent,
      // Being linked is not a reason to show more about an adult than their name.
      dateOfBirth: isDependent ? person.dateOfBirth : null,
      /** What the patient may do with this person's file. */
      theirFile: toAccess(other),
      /** What this person may do with the patient's file. */
      ownFile: toAccess(own),
    };
  });
}

/** Their diagnoses, when they share them. Each time is in their audit log. */
async function listSharedDiagnoses(
  actor: Actor,
  members: Awaited<ReturnType<typeof listMembers>>,
) {
  const shared = members.filter(
    ({ relationship, theirFile: { access, scopes } }) =>
      access !== "NONE" &&
      scopes.includes("DIAGNOSES") &&
      isBloodRelative(relationship),
  );
  if (!shared.length) return [];
  const rows = await db.medicalRecord.findMany({
    where: {
      patientId: { in: shared.map(({ patientId }) => patientId) },
      status: "ACTIVE",
      scope: "DIAGNOSES",
      sensitivity: "NORMAL",
      type: "DIAGNOSIS",
    },
    select: {
      patientId: true,
      diagnosis: { select: { name: true, icd10Code: true } },
    },
  });
  for (const { patientId } of shared)
    await writeAudit({
      ...actor,
      action: "RECORD_VIEWED",
      patientId,
      resourceType: "patient",
      resourceId: patientId,
      metadata: { scopes: ["DIAGNOSES"], allowed: true },
    });
  return rows.flatMap(({ patientId, diagnosis }) => {
    const { relationship, sex } = shared.find(
      (member) => member.patientId === patientId,
    )!;
    return diagnosis ? { relationship, sex, ...diagnosis } : [];
  });
}

/** Everything on the Family page. */
export async function getFamily(actor: Actor) {
  const { id: patientId, ...own } = await getOwnPatient(actor);
  const [members, invitations, history, diagnoses] = await Promise.all([
    listMembers(patientId),
    db.familyLink.findMany({
      where: { relativePatientId: patientId, status: "PENDING" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        relationship: true,
        patient: { select: { fullName: true, sex: true } },
      },
    }),
    db.familyHistoryEntry.findMany({
      where: { patientId },
      orderBy: { id: "asc" },
      select: {
        id: true,
        relationship: true,
        conditionName: true,
        icd10Code: true,
        notes: true,
      },
    }),
    db.diagnosis.findMany({
      where: { record: { patientId, status: "ACTIVE", deletedAt: null } },
      select: { name: true, icd10Code: true },
    }),
  ]);
  const sharedDiagnoses = await listSharedDiagnoses(actor, members);
  return {
    own: {
      name: own.fullName,
      dateOfBirth: own.dateOfBirth,
      bloodType: own.bloodType,
    },
    members,
    invitations: invitations.map(({ id, relationship, patient }) => ({
      id,
      name: patient.fullName,
      sex: patient.sex,
      /** What the one who sent it is to the patient. */
      relationship: INVERSE_RELATIONSHIP[relationship],
    })),
    history: history.map(({ icd10Code, ...entry }) => ({
      ...entry,
      condition: findCondition({ name: entry.conditionName, icd10Code }),
    })),
    risks: findFamilyRisks(
      [
        ...history.map(({ relationship, conditionName, icd10Code }) => ({
          relationship,
          sex: null,
          name: conditionName,
          icd10Code,
        })),
        ...sharedDiagnoses,
      ],
      diagnoses,
    ),
  };
}

/** A file for someone without an account. Whoever adds them manages it (and can't see private records). */
export async function addDependent(
  actor: Actor,
  { name, dateOfBirth, sex, relationship, bloodType }: NewDependent,
) {
  const { id: guardianId, userId } = await getOwnPatient(actor);
  return db.$transaction(async (tx) => {
    const { id: patientId } = await tx.patient.create({
      data: {
        createdById: userId,
        mrn: createMrn(),
        fullName: name,
        dateOfBirth: new Date(dateOfBirth),
        sex,
        bloodType,
        familyLinks: {
          create: {
            relativePatientId: guardianId,
            relationship: INVERSE_RELATIONSHIP[relationship],
            proxyAccess: "MANAGE",
            proxyScopes: [...FAMILY_SCOPES],
            status: "ACTIVE",
            invitedById: userId,
          },
        },
      },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "RECORD_CREATED",
        patientId,
        resourceType: "patient",
        resourceId: patientId,
      },
      tx,
    );
    return { patientId };
  });
}

/**
 * Asks someone with an account to be linked. They get no access by accepting: that is chosen later, when
 * it is clear who they are. The answer is the same when nobody has this email, so it can't be used to
 * find out who is on Atmen.
 */
export async function inviteRelative(
  actor: Actor,
  { email, relationship }: FamilyInvitation,
): Promise<void> {
  const own = await getOwnPatient(actor);
  if (!(await takeAttempt("family-invite", [own.userId])))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "TOO_MANY_ATTEMPTS",
    });
  const relative = await db.patient.findFirst({
    where: {
      user: { email: email.toLowerCase(), role: "PATIENT", status: "APPROVED" },
    },
    select: { id: true, user: { select: { id: true } } },
  });
  if (!relative?.user) return;
  const { user } = relative;
  if (relative.id === own.id)
    throw new TRPCError({ code: "BAD_REQUEST", message: "OWN_EMAIL" });

  await db.$transaction(async (tx) => {
    const links = await lockLinks(tx, own.id, relative.id);
    if (links.some(({ status }) => status === "ACTIVE"))
      throw new TRPCError({ code: "CONFLICT", message: "ALREADY_LINKED" });
    const pair = { patientId: own.id, relativePatientId: relative.id };
    const invitation = {
      ...noAccess(),
      relationship,
      status: "PENDING",
      invitedById: own.userId,
    } as const;
    const old = links.find(({ patientId }) => patientId === own.id);
    // Sent already, so they don't get another message.
    if (old?.status === "PENDING") return;
    if (old)
      await tx.familyLink.update({
        where: { id: old.id },
        data: invitation,
        select: { id: true },
      });
    else
      await tx.familyLink.create({
        data: { ...pair, ...invitation },
        select: { id: true },
      });
    await notify(tx, {
      userId: user.id,
      event: "familyInvitation",
      values: { name: own.fullName },
    });
  });
}

/** Both directions between two people, held until the transaction ends. */
async function lockLinks(tx: Transaction, one: string, other: string) {
  // A link that isn't there yet can't be held, so this holds the two people, always in the same order.
  await tx.$executeRaw`
    SELECT 1 FROM patients WHERE id IN (${one}::uuid, ${other}::uuid) ORDER BY id FOR UPDATE`;
  return tx.familyLink.findMany({
    where: {
      OR: [
        { patientId: one, relativePatientId: other },
        { patientId: other, relativePatientId: one },
      ],
    },
    select: { id: true, patientId: true, status: true, ...LINK },
  });
}

export async function answerInvitation(
  actor: Actor,
  { linkId, accept }: InvitationAnswer,
): Promise<void> {
  const own = await getOwnPatient(actor);
  const status = accept ? "ACTIVE" : "REVOKED";
  await db.$transaction(async (tx) => {
    const invitation = await tx.familyLink.findFirst({
      where: { id: linkId, relativePatientId: own.id, status: "PENDING" },
      select: { patientId: true },
    });
    if (!invitation) throw notFound();
    const links = await lockLinks(tx, own.id, invitation.patientId);
    // Answered already, maybe at the same moment.
    if (links.find(({ id }) => id === linkId)?.status !== "PENDING")
      throw notFound();
    // Both may have invited each other. One answer is enough.
    await tx.familyLink.updateMany({
      where: {
        id: { in: links.map(({ id }) => id) },
        status: "PENDING",
      },
      data: { status },
    });
  });
}

/** Two people with accounts who are linked right now. A dependent's file always has its guardian. */
async function lockActiveLinks(
  tx: Transaction,
  patientId: string,
  relativePatientId: string,
) {
  const links = await lockLinks(tx, patientId, relativePatientId);
  const hasAccount = await tx.patient.count({
    where: { id: relativePatientId, userId: { not: null } },
  });
  const active = links.filter(({ status }) => status === "ACTIVE");
  if (!hasAccount || !active.length) throw notFound();
  return {
    own: links.find((link) => link.patientId === patientId),
    theirs: active.find((link) => link.patientId === relativePatientId),
  };
}

/** The patient decides what a relative may do with their file. It works at once, also taking it back. */
export async function setFamilyAccess(
  actor: Actor,
  { patientId: relativePatientId, access, scopes }: FamilyAccess,
): Promise<void> {
  const { id: patientId, userId } = await getOwnPatient(actor);
  await db.$transaction(async (tx) => {
    const { own, theirs } = await lockActiveLinks(
      tx,
      patientId,
      relativePatientId,
    );
    const data = {
      proxyAccess: access,
      proxyScopes: access === "NONE" ? [] : scopes,
      status: "ACTIVE",
    } as const;
    const { id } = own
      ? await tx.familyLink.update({
          where: { id: own.id },
          data,
          select: { id: true },
        })
      : await tx.familyLink.create({
          data: {
            ...data,
            patientId,
            relativePatientId,
            relationship: INVERSE_RELATIONSHIP[theirs!.relationship],
            invitedById: userId,
          },
          select: { id: true },
        });
    await writeLinkAudit(tx, actor, id, patientId, {
      access,
      scopes: data.proxyScopes,
    });
  });
}

/** Ends the link for both, with all the access it gave. */
export async function removeRelative(
  actor: Actor,
  relativePatientId: string,
): Promise<void> {
  const { id: patientId } = await getOwnPatient(actor);
  await db.$transaction(async (tx) => {
    const { own, theirs } = await lockActiveLinks(
      tx,
      patientId,
      relativePatientId,
    );
    for (const link of [own, theirs]) {
      if (!link) continue;
      await tx.familyLink.update({
        where: { id: link.id },
        data: { ...noAccess(), status: "REVOKED" },
        select: { id: true },
      });
      if (link.proxyAccess !== "NONE")
        await writeLinkAudit(tx, actor, link.id, link.patientId, {
          access: "NONE",
          scopes: [],
        });
    }
  });
}

const getLinkEntry = (
  actor: Actor,
  linkId: string,
  patientId: string,
  { access, scopes }: { access: ProxyAccess; scopes: readonly RecordScope[] },
) =>
  ({
    ...actor,
    action: access === "NONE" ? "CONSENT_REVOKED" : "CONSENT_GRANTED",
    patientId,
    resourceType: "family_link",
    resourceId: linkId,
    metadata: { scopes: [...scopes] },
  }) satisfies Parameters<typeof writeAudit>[0];

const writeLinkAudit = (
  tx: Transaction,
  ...entry: Parameters<typeof getLinkEntry>
) => writeAudit(getLinkEntry(...entry), tx);

/**
 * Nobody in the family sees this file any more, for an account that closes. Returns what to write in the
 * audit log, which has to come last in the transaction. The files this patient looks after stay linked, or
 * their children would have nobody when the account is opened again.
 */
export async function endFamilySharing(
  tx: Transaction,
  actor: Actor,
  patientId: string,
) {
  const shared = await tx.familyLink.findMany({
    where: { patientId, status: "ACTIVE", proxyAccess: { not: "NONE" } },
    select: { id: true },
  });
  await tx.familyLink.updateMany({
    where: {
      OR: [{ patientId }, { relativePatientId: patientId, status: "PENDING" }],
      status: { not: "REVOKED" },
    },
    data: { ...noAccess(), status: "REVOKED" },
  });
  return shared.map(({ id }) =>
    getLinkEntry(actor, id, patientId, { access: "NONE", scopes: [] }),
  );
}

/** For relatives who have no file on Atmen: "my father has diabetes". */
export async function addFamilyHistory(
  actor: Actor,
  { relationship, conditionName, notes }: NewFamilyHistory,
) {
  const { id: patientId, userId } = await getOwnPatient(actor);
  return db.familyHistoryEntry.create({
    data: {
      patientId,
      createdById: userId,
      relationship,
      conditionName,
      notes: notes || null,
    },
    select: { id: true },
  });
}

export async function removeFamilyHistory(
  actor: Actor,
  entryId: string,
): Promise<void> {
  const { id: patientId } = await getOwnPatient(actor);
  const { count } = await db.familyHistoryEntry.deleteMany({
    where: { id: entryId, patientId },
  });
  if (!count) throw notFound();
}
