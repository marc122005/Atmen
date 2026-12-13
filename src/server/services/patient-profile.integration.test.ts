import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { updateProfileSchema } from "~/schemas/patient";
import { db } from "~/server/db";
import { clearAttempts, MAX_ATTEMPTS } from "~/server/lib/ratelimit";
import { confirmUpload, getUploadUrl } from "~/server/services/file";
import { getPatientIdentity } from "~/server/services/patient";
import { setupTestDatabase } from "~/server/test/database";
import { deleteStoredFiles, put, storage } from "~/server/test/files";
import { createTestPatient } from "~/server/test/people";

import { getProfile, updateProfile } from "./patient-profile";

setupTestDatabase();

const NATIONAL_ID = "29203141234567";
const TAKEN = { code: "CONFLICT", message: "NATIONAL_ID_TAKEN" };

const profile = (changes: object = {}) =>
  updateProfileSchema.parse({
    name: " Salma Hassan ",
    phone: "0100 221 9044",
    dateOfBirth: "1992-03-15",
    sex: "FEMALE",
    governorate: "CAIRO",
    nationalId: "",
    avatarFileId: "",
    ...changes,
  });

let patient: Awaited<ReturnType<typeof createTestPatient>>;
let other: Awaited<ReturnType<typeof createTestPatient>>;

beforeEach(async () => {
  clearAttempts();
  patient = await createTestPatient("patient");
  other = await createTestPatient("other");
});
afterEach(deleteStoredFiles);

async function uploadAvatar({ actor } = patient) {
  const image = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const { url, ticket } = await getUploadUrl(actor, {
    kind: "AVATAR",
    mimeType: "image/png",
    size: image.length,
  });
  expect(await put(url, image, "image/png")).toBe(200);
  return (await confirmUpload(actor, { ticket, name: "me.png" })).id;
}

describe("a patient's profile", () => {
  it("is saved, and shows only the start of the national ID", async () => {
    await updateProfile(patient.actor, profile({ nationalId: NATIONAL_ID }));
    expect(await getProfile(patient.actor)).toEqual({
      name: "Salma Hassan",
      email: "patient@example.test",
      phone: "+201002219044",
      maskedNationalId: "2920314•••••••",
      dateOfBirth: "1992-03-15",
      sex: "FEMALE",
      governorate: "CAIRO",
      avatarUrl: null,
    });
    // The account has the same name as the medical file.
    const { name } = await db.user.findUniqueOrThrow({
      where: { id: patient.userId },
    });
    expect(name).toBe("Salma Hassan");
    // Nobody else's file changed.
    expect(await getProfile(other.actor)).toMatchObject({
      name: "other",
      maskedNationalId: null,
    });
  });

  it("stores the national ID and phone encrypted (PRIV-02)", async () => {
    await updateProfile(patient.actor, profile({ nationalId: NATIONAL_ID }));
    const [{ line }] = await db.$queryRaw<[{ line: string }]>`
      SELECT p::text AS line FROM patients p
      WHERE id = ${patient.patientId}::uuid`;
    expect(line).not.toContain(NATIONAL_ID);
    expect(line).not.toContain("1002219044");
  });

  it("keeps the national ID when none is given", async () => {
    await updateProfile(patient.actor, profile({ nationalId: NATIONAL_ID }));
    await updateProfile(patient.actor, profile({ name: "Salma" }));
    expect(await getPatientIdentity(patient.patientId)).toMatchObject({
      nationalId: NATIONAL_ID,
    });
  });

  it("refuses the national ID of another account, and then saves nothing", async () => {
    await updateProfile(other.actor, profile({ nationalId: NATIONAL_ID }));
    await expect(
      updateProfile(patient.actor, profile({ nationalId: NATIONAL_ID })),
    ).rejects.toMatchObject(TAKEN);
    expect(await getProfile(patient.actor)).toMatchObject({
      name: "patient",
      phone: null,
      maskedNationalId: null,
    });
  });

  it("limits trying out national IDs, but not other changes", async () => {
    await updateProfile(other.actor, profile({ nationalId: NATIONAL_ID }));
    const tryIt = () =>
      updateProfile(patient.actor, profile({ nationalId: NATIONAL_ID }));
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++)
      await expect(tryIt()).rejects.toMatchObject(TAKEN);
    await expect(tryIt()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await updateProfile(patient.actor, profile());
  });

  it.each([
    { name: " " },
    { phone: "123" },
    { dateOfBirth: "2999-01-01" },
    { sex: "OTHER" },
    { governorate: "PARIS" },
    { nationalId: "123" },
    { avatarFileId: "1" },
  ])("refuses %o", (change) => {
    expect(() => profile(change)).toThrow();
  });
});

describe("a patient's picture", () => {
  it("is shown with a link that works, and replaces the old one", async () => {
    const first = await uploadAvatar();
    await updateProfile(patient.actor, profile({ avatarFileId: first }));
    const { avatarUrl } = await getProfile(patient.actor);
    expect((await fetch(avatarUrl!)).status).toBe(200);

    const second = await uploadAvatar();
    await updateProfile(patient.actor, profile({ avatarFileId: second }));
    const old = await db.file.findUniqueOrThrow({ where: { id: first } });
    expect(old.deletedAt).not.toBeNull();
    const { data } = await storage.from(old.bucket).exists(old.storageKey);
    expect(data).toBe(false);

    // Saving the same one again keeps it.
    await updateProfile(patient.actor, profile({ avatarFileId: second }));
    const again = await getProfile(patient.actor);
    expect((await fetch(again.avatarUrl!)).status).toBe(200);
  });

  it("can't be someone else's file", async () => {
    const avatarFileId = await uploadAvatar(other);
    await expect(
      updateProfile(patient.actor, profile({ avatarFileId })),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getProfile(patient.actor)).toMatchObject({
      name: "patient",
      avatarUrl: null,
    });
  });
});
