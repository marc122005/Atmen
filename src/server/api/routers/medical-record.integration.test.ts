import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { NewRecord } from "~/schemas/medical-record";
import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import { catchEmails } from "~/server/test/auth-client";
import { signUp } from "~/server/test/callers";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();

beforeEach(() => {
  clearAttempts();
  catchEmails();
});
afterEach(() => vi.unstubAllGlobals());

const NOTE: NewRecord = {
  type: "VISIT_NOTE",
  title: "Note",
  date: "2026-03-10",
  details: "",
  fileIds: [],
};

it("is only for approved patients, each with their own records", async () => {
  const nobody = createCaller(
    await createTRPCContext({ headers: new Headers() }),
  );
  await expect(nobody.medicalRecord.list({})).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });

  const patient = await signUp("patient@example.test");
  const other = await signUp("other@example.test");
  const api = await patient.call();
  const { id: recordId } = await api.medicalRecord.add({ record: NOTE });
  expect((await api.medicalRecord.list({})).items).toHaveLength(1);
  expect(await api.medicalRecord.get({ recordId })).toMatchObject({
    title: "Note",
  });

  // Only doctors answer.
  await expect(
    api.medicalRecord.answerCorrection({
      requestId: crypto.randomUUID(),
      record: null,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  const otherApi = await other.call();
  expect((await otherApi.medicalRecord.list({})).items).toEqual([]);
  await expect(otherApi.medicalRecord.get({ recordId })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });

  for (const data of [
    { status: "PENDING" },
    { status: "APPROVED", role: "DOCTOR", twoFactorEnabled: true },
  ] as const) {
    await db.user.update({ where: { id: patient.userId }, data });
    const { medicalRecord } = await patient.call();
    for (const request of [
      medicalRecord.list({}),
      medicalRecord.add({ record: NOTE }),
      medicalRecord.correct({ recordId, reason: "Typo", record: NOTE }),
      medicalRecord.requestCorrection({ recordId, reason: "Typo" }),
      medicalRecord.export({ locale: "ar" }),
    ])
      await expect(request).rejects.toMatchObject({ code: "FORBIDDEN" });
    // A doctor may open records, but only with a consent (TEST-02).
    await expect(medicalRecord.get({ recordId })).rejects.toMatchObject({
      code: "role" in data ? "NOT_FOUND" : "FORBIDDEN",
    });
  }
});
