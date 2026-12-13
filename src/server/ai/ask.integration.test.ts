import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import { logger } from "~/server/lib/logger";
import { setupTestDatabase } from "~/server/test/database";
import { createTestPatient } from "~/server/test/people";

import { type AiEvent, askAi, openConversation } from "./ask";
import type * as Client from "./client";

const { getAssistantModel } = vi.hoisted(() => ({
  getAssistantModel: vi.fn(),
}));
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof Client>()),
  getAssistantModel,
}));

setupTestDatabase();

const CHUNK = {
  id: "0199a000-0000-7000-8000-000000000001",
  content: "Salma, 01012345678: LDL 142",
};

type DoStream = NonNullable<
  ConstructorParameters<typeof MockLanguageModelV4>[0]
>["doStream"];
function setModel(doStream: DoStream) {
  const model = new MockLanguageModelV4({ doStream });
  getAssistantModel.mockReturnValue(model);
  return model;
}
const answering = (finish: "stop" | "length" | "content-filter" = "stop") =>
  setModel(() =>
    Promise.resolve({
      stream: simulateReadableStream({
        chunks: [
          { type: "response-metadata", modelId: "served-by" },
          { type: "text-start", id: "1" },
          { type: "text-delta", id: "1", delta: "LDL is " },
          { type: "text-delta", id: "1", delta: "142." },
          { type: "text-end", id: "1" },
          {
            type: "finish",
            finishReason: { unified: finish, raw: undefined },
            usage: {
              inputTokens: {
                total: 30,
                noCache: 30,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 5, text: 5, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  );

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let conversation: Awaited<ReturnType<typeof openConversation>>;
beforeEach(async () => {
  patient = await createTestPatient("Salma");
  conversation = await openConversation({
    userId: patient.userId,
    mode: "PATIENT_ASSISTANT",
  });
});

const ask = (
  question: string,
  options: Partial<Parameters<typeof askAi>[0]> = {},
) =>
  askAi({
    conversation,
    locale: "ar",
    question,
    names: ["Salma"],
    instructions: "Answer from the records.",
    promptVersion: "test-1",
    ...options,
  });
async function collect(events: AsyncGenerator<AiEvent>) {
  const all = [];
  for await (const event of events) all.push(event);
  return all;
}
const getMessages = () =>
  db.aiMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { id: "asc" },
  });

describe("an emergency", () => {
  it("is answered with the ambulance first, without records or a model", async () => {
    const model = answering();
    const findChunks = vi.fn();
    const events = await collect(ask("عندي ألم في صدري", { findChunks }));

    expect(events[0]).toMatchObject({
      type: "emergency",
      emergency: "chestPain",
      title: expect.stringContaining("123") as string,
    });
    expect(events.map(({ type }) => type)).toEqual(["emergency", "done"]);
    expect(findChunks).not.toHaveBeenCalled();
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await getMessages()).toMatchObject([
      { role: "USER", content: "عندي ألم في صدري" },
      {
        role: "ASSISTANT",
        isEmergencyRedirect: true,
        safetyFlags: { emergency: "chestPain" },
        model: null,
      },
    ]);
  });

  it("is also saved when the person leaves right away", async () => {
    for await (const event of ask("I can't breathe", { locale: "en" })) {
      expect(event).toMatchObject({ title: "Call 123 now" });
      break;
    }
    expect(await getMessages()).toHaveLength(2);
  });

  it("is a normal question when a doctor asks about a patient", async () => {
    answering();
    conversation = await openConversation({
      userId: patient.userId,
      mode: "DOCTOR_ASSISTANT",
    });
    const events = await collect(ask("When did the chest pain start?"));
    expect(events.map(({ type }) => type)).toEqual(["text", "text", "done"]);
  });
});

describe("a question", () => {
  it("streams the answer, and saves which model and records made it", async () => {
    answering();
    const events = await collect(
      ask("How is my LDL?", { findChunks: () => Promise.resolve([CHUNK]) }),
    );
    const messages = await getMessages();
    expect(events).toEqual([
      { type: "text", text: "LDL is " },
      { type: "text", text: "142." },
      { type: "done", messageId: messages[1]!.id },
    ]);
    expect(messages).toMatchObject([
      { role: "USER", content: "How is my LDL?" },
      {
        role: "ASSISTANT",
        content: "LDL is 142.",
        model: "served-by",
        promptVersion: "test-1",
        retrievedChunkIds: [CHUNK.id],
        tokensIn: 30,
        tokensOut: 5,
        latencyMs: expect.any(Number) as number,
        isEmergencyRedirect: false,
        safetyFlags: null,
      },
    ]);
  });

  it("never tells the provider who it is about", async () => {
    const model = answering();
    await collect(
      ask("I am Salma, ID 29203141234567", {
        findChunks: () => Promise.resolve([CHUNK]),
      }),
    );
    const sent = JSON.stringify(model.doStreamCalls);
    expect(sent).toContain("LDL 142");
    for (const secret of ["Salma", "01012345678", "29203141234567"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it.each(["length", "content-filter"] as const)(
    "is not finished when the model stops with %s",
    async (reason) => {
      answering(reason);
      const events = await collect(ask("How is my LDL?"));
      expect(events.at(-1)).toEqual({ type: "failed" });
      expect((await getMessages())[1]).toMatchObject({
        safetyFlags: { outcome: reason },
      });
    },
  );

  it("fails without putting the question in the logs", async () => {
    const error = vi.spyOn(logger, "error");
    const consoleError = vi.spyOn(console, "error");
    setModel(() =>
      Promise.reject(
        new APICallError({
          message: "no key",
          url: "https://provider.test",
          requestBodyValues: { question: "SECRET" },
          statusCode: 401,
          isRetryable: false,
        }),
      ),
    );
    expect(await collect(ask("SECRET"))).toEqual([{ type: "failed" }]);
    expect((await getMessages())[1]).toMatchObject({
      content: "",
      safetyFlags: { outcome: "error" },
    });
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 401 }),
      "ai call failed",
    );
    expect(consoleError).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("keeps what was shown when the person leaves in the middle", async () => {
    answering();
    for await (const event of ask("How is my LDL?")) {
      expect(event.type).toBe("text");
      break;
    }
    expect((await getMessages())[1]).toMatchObject({
      content: "LDL is ",
      safetyFlags: { outcome: "stopped" },
    });
  });
});

describe("opening a conversation", () => {
  const open = (userId: string, mode: "PATIENT_ASSISTANT" | "BOOKING_AGENT") =>
    openConversation({ id: conversation.id, userId, mode });

  it("continues your own", async () => {
    expect(await open(patient.userId, "PATIENT_ASSISTANT")).toEqual(
      conversation,
    );
  });

  it("hides someone else's, and one of another kind", async () => {
    const other = await createTestPatient("other");
    await expect(open(other.userId, "PATIENT_ASSISTANT")).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
    await expect(open(patient.userId, "BOOKING_AGENT")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
