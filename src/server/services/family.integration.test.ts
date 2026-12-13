import { beforeEach, describe, expect, it } from "vitest";

import { familyAccessSchema, FAMILY_SCOPES } from "~/schemas/family";
import {
  addRecordSchema,
  newRecordSchema,
  recordListSchema,
} from "~/schemas/medical-record";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { RecordScope } from "../../../generated/prisma/enums";

import { listAccessLog } from "./access";
import { getFamilyCard, saveOwnCard } from "./emergency-card";
import {
  addDependent,
  addFamilyHistory,
  answerInvitation,
  getFamily,
  inviteRelative,
  removeFamilyHistory,
  removeRelative,
  setFamilyAccess,
} from "./family";
import { getViewUrl } from "./file";
import { addRecord, getRecord, listRecords } from "./medical-record";
import { correctRecord, requestCorrection } from "./record-correction";
import { exportRecords } from "./record-export";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };
type Patient = Awaited<ReturnType<typeof createTestPatient>>;

let father: Patient;
let mother: Patient;
let stranger: Patient;
beforeEach(async () => {
  clearAttempts();
  father = await createTestPatient("father");
  mother = await createTestPatient("mother");
  stranger = await createTestPatient("stranger");
});

const addSon = () =>
  addDependent(father.actor, {
    name: "Youssef",
    dateOfBirth: "2019-05-01",
    sex: "MALE",
    relationship: "CHILD",
    bloodType: "O_POS",
  });
const note = (title: string) =>
  newRecordSchema.parse({
    type: "VISIT_NOTE",
    title,
    date: "2026-03-10",
    details: "",
    fileIds: [],
  });
const add = (person: Patient, title: string, patientId?: string) =>
  addRecord(person.actor, { patientId, record: note(title) });
const list = async (person: Patient, patientId?: string) =>
  (
    await listRecords(person.actor, recordListSchema.parse({ patientId }))
  ).items.map(({ title }) => title);

/** A record as a clinic would add it. */
const createRecord = (
  patientId: string,
  data: {
    title: string;
    scope?: RecordScope;
    sensitivity?: "NORMAL" | "RESTRICTED";
    doctorId?: string;
  },
  createdById = stranger.userId,
) =>
  db.medicalRecord.create({
    data: {
      patientId,
      createdById,
      type: "VISIT_NOTE",
      scope: "VISITS",
      source: "DOCTOR",
      occurredAt: new Date("2026-03-11"),
      clinicalNote: { create: { noteText: "Text" } },
      ...data,
    },
  });

/** Father and mother are husband and wife on Atmen. */
async function link() {
  await inviteRelative(father.actor, {
    email: "Mother@example.test",
    relationship: "SPOUSE",
  });
  const { invitations } = await getFamily(mother.actor);
  await answerInvitation(mother.actor, {
    linkId: invitations[0]!.id,
    accept: true,
  });
}
const share = (
  from: Patient,
  to: Patient,
  access: "NONE" | "VIEW" | "MANAGE",
  scopes: RecordScope[] = [],
) =>
  setFamilyAccess(
    from.actor,
    familyAccessSchema.parse({ patientId: to.patientId, access, scopes }),
  );

describe("a dependent", () => {
  it("has a file that their parent manages", async () => {
    const { patientId } = await addSon();
    expect((await getFamily(father.actor)).members).toMatchObject([
      {
        patientId,
        name: "Youssef",
        relationship: "CHILD",
        isDependent: true,
        theirFile: { access: "MANAGE", scopes: [...FAMILY_SCOPES] },
        ownFile: { access: "NONE", scopes: [] },
      },
    ]);

    await add(father, "Own");
    const { id } = await add(father, "Fever", patientId);
    expect(await list(father, patientId)).toEqual(["Fever"]);
    expect(await list(father)).toEqual(["Own"]);
    expect(await getRecord(father.actor, id)).toMatchObject({
      canCorrect: "directly",
    });
    await correctRecord(father.actor, {
      recordId: id,
      reason: "Typo",
      record: note("High fever"),
    });
    expect(await list(father, patientId)).toEqual(["High fever"]);
    const { pdf } = await exportRecords(father.actor, {
      patientId,
      locale: "ar",
    });
    expect(Buffer.from(pdf, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("is closed to everyone else, also in the audit log", async () => {
    const { patientId } = await addSon();
    const { id } = await add(father, "Fever", patientId);
    for (const attempt of [
      () => list(stranger, patientId),
      () => add(stranger, "Note", patientId),
      () => getRecord(stranger.actor, id),
      () => exportRecords(stranger.actor, { patientId, locale: "en" }),
      () => getFamilyCard(stranger.actor, patientId),
      () =>
        correctRecord(stranger.actor, {
          recordId: id,
          reason: "Typo",
          record: note("Other"),
        }),
    ])
      await expect(attempt()).rejects.toMatchObject(NOT_FOUND);
    const refused = await db.auditLog.findMany({
      where: { patientId, actorUserId: stranger.userId },
      select: { metadata: true },
    });
    expect(refused).toHaveLength(5);
    for (const { metadata } of refused)
      expect(metadata).toMatchObject({ allowed: false });
  });

  it("can't be unlinked: nobody would look after the file", async () => {
    const { patientId } = await addSon();
    await expect(removeRelative(father.actor, patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(await list(father, patientId)).toEqual([]);
  });

  it("gets the files their parent uploaded", async () => {
    const { patientId } = await addSon();
    const { id: fileId } = await db.file.create({
      data: {
        ownerUserId: father.userId,
        patientId: father.patientId,
        bucket: "records",
        storageKey: "key",
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "",
        purpose: "MEDICAL_DOCUMENT",
        status: "READY",
      },
    });
    const record = { ...note("Vaccines"), fileIds: [fileId] };
    await addRecord(father.actor, addRecordSchema.parse({ patientId, record }));
    expect(
      await db.file.findUniqueOrThrow({ where: { id: fileId } }),
    ).toMatchObject({ patientId });
  });
});

describe("private records", () => {
  it("are never shown to family, not even to a guardian", async () => {
    const { patientId } = await addSon();
    const isolated = [
      await createRecord(patientId, {
        title: "Restricted",
        sensitivity: "RESTRICTED",
      }),
      await createRecord(patientId, {
        title: "Therapy",
        scope: "MENTAL_HEALTH",
      }),
    ];
    await createRecord(patientId, { title: "Cold" });
    expect(await list(father, patientId)).toEqual(["Cold"]);
    for (const { id } of isolated) {
      await expect(getRecord(father.actor, id)).rejects.toMatchObject(
        NOT_FOUND,
      );
      await expect(
        requestCorrection(father.actor, { recordId: id, reason: "Wrong" }),
      ).rejects.toMatchObject(NOT_FOUND);
    }
    const { id: fileId } = await db.file.create({
      data: {
        ownerUserId: stranger.userId,
        patientId,
        bucket: "records",
        storageKey: "key",
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "",
        purpose: "MEDICAL_DOCUMENT",
        status: "READY",
        records: { create: { recordId: isolated[0]!.id } },
      },
    });
    await expect(getViewUrl(father.actor, fileId)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("can't be shared by mistake", async () => {
    await link();
    expect(() => share(father, mother, "VIEW", ["MENTAL_HEALTH"])).toThrow();
    await expect(
      db.familyLink.updateMany({ data: { proxyScopes: ["MENTAL_HEALTH"] } }),
    ).rejects.toThrow(/family_links_no_mental_health/);
  });
});

describe("an invitation", () => {
  it("links two people without giving access", async () => {
    await link();
    const [member] = (await getFamily(father.actor)).members;
    expect(member).toMatchObject({
      name: "mother",
      relationship: "SPOUSE",
      isDependent: false,
      dateOfBirth: null,
      theirFile: { access: "NONE" },
      ownFile: { access: "NONE" },
    });
    expect((await getFamily(mother.actor)).members).toMatchObject([
      { name: "father", relationship: "SPOUSE" },
    ]);
    await expect(list(father, mother.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(list(mother, father.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("is sent once, and says the same for an email nobody has", async () => {
    const invite = (email: string) =>
      inviteRelative(father.actor, { email, relationship: "PARENT" });
    expect(await invite("nobody@example.test")).toBeUndefined();
    expect(await invite("mother@example.test")).toBeUndefined();
    expect(await invite("mother@example.test")).toBeUndefined();
    expect(await db.notification.findMany()).toMatchObject([
      { userId: mother.userId, channel: "IN_APP" },
    ]);
    // Who sent it doesn't see that it arrived.
    expect((await getFamily(father.actor)).members).toEqual([]);
    expect((await getFamily(mother.actor)).invitations).toMatchObject([
      { name: "father", relationship: "CHILD" },
    ]);
    await expect(invite("father@example.test")).rejects.toMatchObject({
      message: "OWN_EMAIL",
    });
    await invite("nobody@example.test");
    await expect(invite("nobody@example.test")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("can only be answered once, by the person it is for", async () => {
    await inviteRelative(father.actor, {
      email: "mother@example.test",
      relationship: "SPOUSE",
    });
    const { id: linkId } = await db.familyLink.findFirstOrThrow();
    for (const { actor } of [father, stranger])
      await expect(
        answerInvitation(actor, { linkId, accept: true }),
      ).rejects.toMatchObject(NOT_FOUND);
    await answerInvitation(mother.actor, { linkId, accept: false });
    await expect(
      answerInvitation(mother.actor, { linkId, accept: true }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect((await getFamily(father.actor)).members).toEqual([]);
  });

  it("from both sides needs one answer", async () => {
    await inviteRelative(mother.actor, {
      email: "father@example.test",
      relationship: "SPOUSE",
    });
    await link();
    expect((await getFamily(father.actor)).invitations).toEqual([]);
    expect((await getFamily(father.actor)).members).toHaveLength(1);
  });
});

describe("access for a relative", () => {
  it("is only for what was chosen, and stops at once", async () => {
    await link();
    await add(father, "Visit");
    const lab = await createRecord(father.patientId, {
      title: "Lab",
      scope: "LABS",
    });
    await share(father, mother, "VIEW", ["LABS"]);
    expect(await list(mother, father.patientId)).toEqual(["Lab"]);
    expect(await getRecord(mother.actor, lab.id)).toMatchObject({
      canCorrect: null,
    });
    await expect(add(mother, "Note", father.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    // It only goes one way.
    await expect(list(father, mother.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );

    await share(father, mother, "NONE", ["LABS"]);
    await expect(getRecord(mother.actor, lab.id)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(list(mother, father.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("lets someone who manages the file add only to the shared parts", async () => {
    await link();
    await share(father, mother, "MANAGE", ["VISITS"]);
    const { id } = await add(mother, "Checkup", father.patientId);
    await expect(
      addRecord(mother.actor, {
        patientId: father.patientId,
        record: newRecordSchema.parse({
          ...note("Sugar"),
          type: "LAB_REPORT",
          labName: "",
        }),
      }),
    ).rejects.toMatchObject(NOT_FOUND);
    // The patient can correct what a relative wrote in their file.
    expect(await getRecord(father.actor, id)).toMatchObject({
      canCorrect: "directly",
    });
  });

  it("needs an active link", async () => {
    await expect(share(father, mother, "VIEW")).rejects.toMatchObject(
      NOT_FOUND,
    );
    await link();
    await share(father, mother, "VIEW", ["VISITS"]);
    await share(mother, father, "VIEW", ["VISITS"]);
    await removeRelative(mother.actor, father.patientId);
    await expect(list(mother, father.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(list(father, mother.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(share(father, mother, "VIEW")).rejects.toMatchObject(
      NOT_FOUND,
    );
    // Linked again, the old access doesn't come back.
    await link();
    await expect(list(mother, father.patientId)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("is not a way in for doctors", async () => {
    await link();
    const doctor = await createTestDoctor("doctor");
    await expect(
      listRecords(
        doctor.actor,
        recordListSchema.parse({ patientId: father.patientId }),
      ),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("shows the emergency card, without the link of its QR code", async () => {
    await link();
    await share(father, mother, "VIEW");
    expect(await getFamilyCard(mother.actor, father.patientId)).toBeNull();
    await saveOwnCard(father.actor, {
      bloodType: "A_NEG",
      resuscitationStatus: "UNKNOWN",
      organDonor: null,
      conditions: "",
      contacts: [],
    });
    const card = await getFamilyCard(mother.actor, father.patientId);
    expect(card).toMatchObject({ profile: { bloodType: "A_NEG" } });
    expect(card!.profile).not.toHaveProperty("url");
  });

  it("is in the patient's access log, with the name of the relative", async () => {
    await link();
    await share(father, mother, "VIEW", ["VISITS"]);
    await list(mother, father.patientId);
    await removeRelative(mother.actor, father.patientId);
    const { items } = await listAccessLog(father.actor, { limit: 20 });
    expect(items).toMatchObject([
      {
        action: "CONSENT_REVOKED",
        isFamilyLink: true,
        isOwn: false,
        relativeName: "mother",
      },
      {
        action: "RECORD_VIEWED",
        relativeName: "mother",
        scopes: ["VISITS"],
      },
      {
        action: "CONSENT_GRANTED",
        isOwn: true,
        familyGrantee: "mother",
        scopes: ["VISITS"],
      },
    ]);
  });
});

describe("family history", () => {
  it("shows what runs in the family", async () => {
    const { id } = await addFamilyHistory(father.actor, {
      relationship: "PARENT",
      conditionName: "Type 2 diabetes",
      notes: "",
    });
    await addFamilyHistory(father.actor, {
      relationship: "SPOUSE",
      conditionName: "Glaucoma",
      notes: "Since 2020",
    });
    const { history, risks } = await getFamily(father.actor);
    expect(history).toMatchObject([
      { id, condition: "diabetes", notes: null },
      { condition: "glaucoma", notes: "Since 2020" },
    ]);
    expect(risks).toEqual([
      {
        condition: "diabetes",
        relatives: [{ relationship: "PARENT", sex: null }],
        isOwn: false,
      },
    ]);

    await expect(removeFamilyHistory(mother.actor, id)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await removeFamilyHistory(father.actor, id);
    expect((await getFamily(father.actor)).risks).toEqual([]);
  });

  it("uses the diagnoses that relatives share, and no others", async () => {
    const { patientId } = await addSon();
    const addDiagnosis = (title: string, sensitivity?: "RESTRICTED") =>
      db.medicalRecord.create({
        data: {
          patientId,
          createdById: father.userId,
          type: "DIAGNOSIS",
          scope: "DIAGNOSES",
          source: "PATIENT_UPLOAD",
          occurredAt: new Date("2026-03-11"),
          title,
          sensitivity,
          diagnosis: { create: { name: title, clinicalStatus: "ACTIVE" } },
        },
      });
    await addDiagnosis("Thalassemia");
    await addDiagnosis("Glaucoma", "RESTRICTED");
    expect((await getFamily(father.actor)).risks).toEqual([
      {
        condition: "thalassemia",
        relatives: [{ relationship: "CHILD", sex: "MALE" }],
        isOwn: false,
      },
    ]);
  });
});
