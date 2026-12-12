import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import type { RecordScope } from "../../../generated/prisma/enums";

import { setupTestDatabase } from "./database";

setupTestDatabase();

let nextNumber = 0;
let userId: string;
let patientId: string;
let recordId: string;

const createPatient = async () => {
  const patient = await db.patient.create({
    data: {
      mrn: `MRN-${++nextNumber}`,
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById: userId,
    },
  });
  return patient.id;
};

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "user@example.test", role: "PATIENT" },
  });
  userId = user.id;
  patientId = await createPatient();
  const record = await db.medicalRecord.create({
    data: {
      patientId,
      type: "LAB_REPORT",
      scope: "LABS",
      occurredAt: new Date("2026-09-21T10:00:00Z"),
      title: "Test",
      source: "DOCTOR",
      createdById: userId,
    },
  });
  recordId = record.id;
});

/** An embedding that points in one direction: the same `axis` is the closest match. */
const embedding = (axis: number, size = 1024) =>
  JSON.stringify(Array.from({ length: size }, (_, i) => (i === axis ? 1 : 0)));

type Chunk = {
  index?: number;
  patient?: string;
  scope?: RecordScope;
  vector?: string;
};

const addChunk = async ({
  index = 0,
  patient = patientId,
  scope = "LABS",
  vector = embedding(index),
}: Chunk = {}) => {
  const [row] = await db.$queryRaw<[{ id: string }]>`
    INSERT INTO document_chunks
      (id, patient_id, record_id, scope, chunk_index, content, embedding, embedding_model, token_count, updated_at)
    VALUES
      (gen_random_uuid(), ${patient}::uuid, ${recordId}::uuid, ${scope}::record_scope, ${index},
       ${`chunk ${index}`}, ${vector}::extensions.vector, 'test', 1, now())
    RETURNING id`;
  return row.id;
};

describe("document chunks", () => {
  it("finds the closest chunk first", async () => {
    for (const index of [0, 1, 2]) await addChunk({ index });
    const rows = await db.$queryRaw<{ content: string }[]>`
      SELECT content FROM document_chunks
      WHERE patient_id = ${patientId}::uuid AND scope = 'LABS'
      ORDER BY embedding OPERATOR(extensions.<=>) ${embedding(1)}::extensions.vector
      LIMIT 1`;
    expect(rows).toEqual([{ content: "chunk 1" }]);
  });

  it("has a real vector index, which the Prisma schema can't show", async () => {
    const [row] = await db.$queryRaw<[{ definition: string }]>`
      SELECT indexdef AS definition FROM pg_indexes
      WHERE indexname = 'document_chunks_embedding_hnsw'`;
    expect(row.definition).toContain("USING hnsw");
    expect(row.definition).toContain("vector_cosine_ops");
  });

  it("only takes embeddings of the chosen model's size", async () => {
    await expect(addChunk({ vector: embedding(0, 768) })).rejects.toThrow(
      /expected 1024 dimensions/,
    );
  });

  it("always has the patient and scope of its record (AUTHZ-04)", async () => {
    const wrong: Chunk[] = [
      { patient: await createPatient() },
      // Labelled like this, a doctor allowed to see visits could read a lab result.
      { scope: "VISITS" },
    ];
    for (const chunk of wrong)
      await expect(addChunk(chunk)).rejects.toThrow(/foreign key/i);
  });
});

describe("AI conversations", () => {
  const createAnswer = async () => {
    const conversation = await db.aiConversation.create({
      data: {
        userId,
        mode: "PATIENT_ASSISTANT",
        messages: { create: { role: "ASSISTANT", content: "Test" } },
      },
      include: { messages: true },
    });
    return { conversation, messageId: conversation.messages[0]!.id };
  };

  it("keeps a citation when its record is split into new chunks", async () => {
    const { messageId } = await createAnswer();
    const chunkId = await addChunk();
    const { id } = await db.aiCitation.create({
      data: { messageId, recordId, chunkId },
    });
    await db.documentChunk.deleteMany();
    expect(
      await db.aiCitation.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ recordId, chunkId: null });
  });

  it("deletes a conversation with everything in it, but never the record", async () => {
    const { conversation, messageId } = await createAnswer();
    await db.aiCitation.create({ data: { messageId, recordId } });
    await db.aiActionProposal.create({
      data: {
        messageId,
        userId,
        actionType: "BOOK_APPOINTMENT",
        payload: {},
        idempotencyKey: "key",
        expiresAt: new Date(),
      },
    });
    await db.aiConversation.delete({ where: { id: conversation.id } });
    expect(await db.aiMessage.count()).toBe(0);
    expect(await db.aiCitation.count()).toBe(0);
    expect(await db.aiActionProposal.count()).toBe(0);
    expect(await db.medicalRecord.count()).toBe(1);
  });

  it("never mixes two patients in a document analysis", async () => {
    const file = await db.file.create({
      data: {
        ownerUserId: userId,
        patientId,
        bucket: "records",
        storageKey: "test",
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "test",
        purpose: "LAB_REPORT",
      },
    });
    const analyze = (patient: string) =>
      db.documentAnalysis.create({
        data: { patientId: patient, fileId: file.id, model: "test" },
      });
    await expect(analyze(await createPatient())).rejects.toMatchObject({
      code: "P2003",
    });
    expect(await analyze(patientId)).toMatchObject({ status: "QUEUED" });
  });
});
