import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { chooseBranch, getActiveClinic } from "~/server/services/active-clinic";
import {
  type ClinicContext,
  getClinicSettings,
  saveBranch,
  saveRoom,
  saveService,
  setOpeningHours,
  updateClinicContact,
} from "~/server/services/clinic-settings";
import { confirmUpload, getUploadUrl } from "~/server/services/file";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { deleteStoredFiles, put } from "~/server/test/files";

setupTestDatabase();
afterEach(deleteStoredFiles);

const NOT_FOUND = { code: "NOT_FOUND" };
/** Changes of a row that isn't there. tRPC turns it into NOT_FOUND. */
const NO_ROW = { code: "P2025" };

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
const contextOf = ({ clinicId, ownerId }: Clinic): ClinicContext => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER",
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});

beforeEach(async () => {
  a = await createTestClinic("a");
  b = await createTestClinic("b");
});

const getAreaId = async ({ branchId }: Clinic) =>
  (await db.clinicBranch.findUniqueOrThrow({ where: { id: branchId } })).areaId;

const SERVICE = {
  serviceId: null,
  nameAr: "كشف",
  nameEn: "Visit",
  pricePiasters: 55_000,
  durationMinutes: 30,
  visitType: null,
  isActive: true,
};

describe("clinic settings", () => {
  it("keep branches with their own rooms and hours", async () => {
    const clinic = contextOf(a);
    const details = {
      name: "Second",
      areaId: await getAreaId(a),
      addressLine: "2 Street",
      phone: "",
    };
    await saveBranch(clinic, { branchId: null, ...details });
    const { id: second } = await db.clinicBranch.findFirstOrThrow({
      where: { name: "Second" },
    });
    await saveBranch(clinic, { branchId: second, ...details, phone: "16000" });
    const room = { roomId: null, name: "Room 1", isActive: true };
    await saveRoom(clinic, { ...room, branchId: a.branchId });
    await saveRoom(clinic, { ...room, branchId: second });
    const days = [{ weekday: 6, startTime: "09:00", endTime: "00:00" }];
    await setOpeningHours(clinic, second, days);

    const { branches } = await getClinicSettings(clinic);
    expect(branches).toMatchObject([
      { id: a.branchId, isMain: true, openDays: [], rooms: [{}] },
      {
        id: second,
        isMain: false,
        phone: "16000",
        openDays: days,
        rooms: [{ name: "Room 1", isActive: true }],
      },
    ]);

    await expect(
      saveRoom(clinic, { ...room, branchId: second }),
    ).rejects.toMatchObject({ code: "CONFLICT", message: "NAME_TAKEN" });
    const roomId = branches[1]!.rooms[0]!.id;
    await saveRoom(clinic, {
      roomId,
      branchId: second,
      name: "Lab",
      isActive: false,
    });
    expect((await getClinicSettings(clinic)).branches[1]!.rooms).toEqual([
      { id: roomId, name: "Lab", isActive: false },
    ]);
  });

  it("keep services with a price in piasters", async () => {
    const clinic = contextOf(a);
    await saveService(clinic, SERVICE);
    const [service] = (await getClinicSettings(clinic)).services;
    await saveService(clinic, {
      ...SERVICE,
      serviceId: service!.id,
      pricePiasters: 60_000,
      isActive: false,
    });
    expect((await getClinicSettings(clinic)).services).toEqual([
      { ...service, pricePiasters: 60_000, isActive: false },
    ]);
  });

  it("never change another clinic (AUTHZ-06)", async () => {
    await saveService(contextOf(b), SERVICE);
    await saveRoom(contextOf(b), {
      roomId: null,
      branchId: b.branchId,
      name: "Room",
      isActive: true,
    });
    const before = await getClinicSettings(contextOf(b));
    const clinic = contextOf(a);
    const areaId = await getAreaId(b);
    const { branchId } = b;

    const attempts = [
      () =>
        saveBranch(clinic, {
          branchId,
          name: "Mine",
          areaId,
          addressLine: "Mine",
          phone: "",
        }),
      () => setOpeningHours(clinic, branchId, []),
      () =>
        saveRoom(clinic, {
          roomId: before.branches[0]!.rooms[0]!.id,
          branchId,
          name: "Mine",
          isActive: false,
        }),
      () =>
        saveService(clinic, { ...SERVICE, serviceId: before.services[0]!.id }),
    ];
    for (const attempt of attempts)
      await expect(attempt()).rejects.toMatchObject(NO_ROW);
    // A new room in their branch: the database refuses it.
    await expect(
      saveRoom(clinic, {
        roomId: null,
        branchId,
        name: "Mine",
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    expect(await getClinicSettings(contextOf(b))).toEqual(before);
  });

  it("replace the logo, and only with one the owner uploaded", async () => {
    // A real picture: 1 × 1 pixel.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    const upload = async (clinic: Clinic) => {
      const { actor } = contextOf(clinic);
      const { url, ticket } = await getUploadUrl(actor, {
        kind: "CLINIC_LOGO",
        mimeType: "image/png",
        size: png.length,
      });
      await put(url, png, "image/png");
      return (await confirmUpload(actor, { ticket, name: "logo.png" })).id;
    };
    const clinic = contextOf(a);
    const contact = { phone: "16000", email: "" };
    const first = await upload(a);
    await updateClinicContact(clinic, { ...contact, logoFileId: first });
    const { logoUrl } = await getClinicSettings(clinic);
    expect((await fetch(logoUrl!)).status).toBe(200);

    const second = await upload(a);
    await updateClinicContact(clinic, { ...contact, logoFileId: second });
    expect((await fetch(logoUrl!)).ok).toBe(false);
    // Saving the rest again keeps it.
    await updateClinicContact(clinic, { ...contact, logoFileId: "" });
    await expect(
      updateClinicContact(clinic, { ...contact, logoFileId: await upload(b) }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(
      await db.clinic.findUniqueOrThrow({ where: { id: a.clinicId } }),
    ).toMatchObject({ logoFileId: second, phone: "16000", email: null });
  });
});

describe("the active clinic", () => {
  const start = (userId: string) =>
    db.session.create({
      data: {
        userId,
        token: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
  const join = (userId: string, clinicId: string) =>
    db.clinicMember.create({
      data: { userId, clinicId, memberRole: "STAFF", status: "ACTIVE" },
    });
  const read = (id: string) => db.session.findUniqueOrThrow({ where: { id } });

  it("is chosen for someone who hasn't chosen yet", async () => {
    const session = await start(a.ownerId);
    expect(await getActiveClinic(session)).toMatchObject({
      clinicId: a.clinicId,
      branchId: a.branchId,
      memberRole: "OWNER",
      choices: [{ clinicId: a.clinicId }],
    });
    expect((await read(session.id)).activeClinicId).toBe(a.clinicId);
  });

  it("switches to a branch of another clinic, for its members only", async () => {
    const session = await start(a.ownerId);
    await expect(chooseBranch(session, b.branchId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    const { id } = await join(a.ownerId, b.clinicId);
    await chooseBranch(session, b.branchId);
    const active = await getActiveClinic(await read(session.id), b.branchId);
    expect(active).toMatchObject({
      clinicId: b.clinicId,
      branchId: b.branchId,
      memberRole: "STAFF",
    });
    expect(active?.choices).toHaveLength(2);

    // Without a place in it any more, they are back in their own.
    await db.clinicMember.update({
      where: { id },
      data: { status: "REMOVED" },
    });
    expect(
      await getActiveClinic(await read(session.id), b.branchId),
    ).toMatchObject({ clinicId: a.clinicId, branchId: a.branchId });
    expect((await read(session.id)).activeClinicId).toBe(a.clinicId);
  });

  it("is never a clinic that isn't approved", async () => {
    await db.clinic.update({
      where: { id: a.clinicId },
      data: { verificationStatus: "REVOKED" },
    });
    const session = await start(a.ownerId);
    expect(await getActiveClinic(session)).toBeNull();
    await expect(chooseBranch(session, a.branchId)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });
});
