import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import { blindIndex } from "~/server/lib/encryption";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  changeRole,
  createAdmin,
  endSessions,
  getUserSummary,
  listUsers,
  reactivateAccount,
  suspendAccount,
} from "~/server/services/admin-users";
import { getPublicDoctor } from "~/server/services/doctor-directory";
import {
  catchEmails,
  createBrowser,
  type SentEmail,
} from "~/server/test/auth-client";
import { signUp } from "~/server/test/callers";
import { setupTestDatabase } from "~/server/test/database";

vi.mock("next/server", () => ({
  after: (task: Promise<unknown>) => void task,
}));

setupTestDatabase();
afterEach(() => vi.unstubAllGlobals());

let sent: SentEmail[];
let actor: Parameters<typeof suspendAccount>[0];

beforeEach(async () => {
  clearAttempts();
  sent = catchEmails();
  const { id } = await db.user.create({
    data: {
      name: "Boss",
      email: "boss@example.test",
      emailVerified: true,
      role: "ADMIN",
      status: "APPROVED",
    },
  });
  actor = { actorUserId: id, actorRole: "ADMIN", ip: null, userAgent: null };
});

const getActions = async () =>
  (
    await db.auditLog.findMany({
      where: { actorUserId: actor.actorUserId },
      orderBy: { createdAt: "asc" },
    })
  ).map(({ action }) => action);

describe("finding people", () => {
  it("works by name, email, phone and id", async () => {
    const phone = "+201002219044";
    const { id } = await db.user.create({
      data: {
        name: "Salma Hassan",
        email: "salma@example.test",
        role: "PATIENT",
        phoneHash: blindIndex(phone, "digits"),
      },
    });
    const list = async (changes: object) =>
      (await listUsers({ group: "ALL", limit: 20, ...changes })).items.map(
        ({ name }) => name,
      );
    expect(await list({})).toEqual(["Salma Hassan", "Boss"]);
    for (const search of ["sAlma", "Salma@example.test", "01002219044", id])
      expect(await list({ search })).toEqual(["Salma Hassan"]);
    expect(await list({ search: "salma@" })).toEqual([]);
    expect(await list({ group: "ADMINS" })).toEqual(["Boss"]);
    expect(await list({ group: "CLINICS" })).toEqual([]);
    expect(await list({ status: "PENDING" })).toEqual(["Salma Hassan"]);
  });

  it("shows an account without saying anything about its medical file", async () => {
    const { userId } = await signUp("salma@example.test");
    const summary = await getUserSummary(actor, userId);
    expect(summary).toMatchObject({
      role: "PATIENT",
      sessionCount: 1,
      possibleRoles: [],
      isYou: false,
    });
    expect(JSON.stringify(summary)).not.toMatch(
      /patient"|nationalId|mrn|birth/,
    );
  });
});

describe("a suspended account", () => {
  it("is signed out everywhere at once, until it is opened again", async () => {
    const { userId, browser } = await signUp("salma@example.test");
    expect(await db.session.count({ where: { userId } })).toBe(1);

    await suspendAccount(actor, userId);
    expect(await db.session.count({ where: { userId } })).toBe(0);
    expect((await browser.get("/get-session")).body).toBeNull();

    await reactivateAccount(actor, userId);
    expect(await getUserSummary(actor, userId)).toMatchObject({
      status: "APPROVED",
    });
    // Nothing to do the second time.
    await reactivateAccount(actor, userId);
    expect(await getActions()).toEqual([
      "ACCOUNT_SUSPENDED",
      "ACCOUNT_REACTIVATED",
    ]);
  });

  it("only opens as far as its license allows", async () => {
    const { id } = await db.user.create({
      data: {
        name: "Amr",
        email: "amr@example.test",
        role: "DOCTOR",
        status: "SUSPENDED",
        doctor: {
          create: { licenseNumber: "1", verificationStatus: "PENDING" },
        },
      },
    });
    const open = async () => {
      await reactivateAccount(actor, id);
      return (await getUserSummary(actor, id)).status;
    };
    expect(await open()).toBe("PENDING");
    await suspendAccount(actor, id);
    await db.doctor.updateMany({ data: { verificationStatus: "REVOKED" } });
    expect(await open()).toBe("REJECTED");
  });

  it("can't be your own", async () => {
    const own = { message: "YOUR_OWN_ACCOUNT" };
    const id = actor.actorUserId!;
    await expect(suspendAccount(actor, id)).rejects.toMatchObject(own);
    await expect(
      changeRole(actor, { accountId: id, newRole: "PATIENT" }),
    ).rejects.toMatchObject(own);
    await expect(suspendAccount(actor, randomUUID())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("changing a role", () => {
  it("only goes to one the account has the details for", async () => {
    const { userId } = await signUp("salma@example.test");
    const change = (newRole: "ADMIN" | "DOCTOR") =>
      changeRole(actor, { accountId: userId, newRole });
    for (const role of ["ADMIN", "DOCTOR"] as const)
      await expect(change(role)).rejects.toMatchObject({
        message: "ROLE_NOT_POSSIBLE",
      });
    await db.doctor.create({
      data: { userId, licenseNumber: "1", verificationStatus: "PENDING" },
    });
    await change("DOCTOR");
    expect(await getUserSummary(actor, userId)).toMatchObject({
      role: "DOCTOR",
      // The license still has to be checked.
      status: "PENDING",
      sessionCount: 0,
      possibleRoles: ["PATIENT"],
    });
    expect(await getActions()).toEqual(["ROLE_CHANGED"]);
  });
});

it("ends every session of someone who can still sign in", async () => {
  const { userId } = await signUp("salma@example.test");
  await endSessions(actor, userId);
  expect(await getUserSummary(actor, userId)).toMatchObject({
    status: "APPROVED",
    sessionCount: 0,
  });
  expect(await getActions()).toEqual(["SESSIONS_REVOKED"]);
});

it("makes another admin, who chooses a password by email (AUTH-02)", async () => {
  const email = "new-admin@example.test";
  await createAdmin(actor, { name: "Mariam", email });
  await expect(
    createAdmin(actor, { name: "Again", email: email.toUpperCase() }),
  ).rejects.toMatchObject({ message: "EMAIL_TAKEN" });

  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.to).toBe(email);
  const link = /https?:\S+reset-password\S+/.exec(sent[0]!.text)![0];
  const token = /reset-password\/([^?]+)/.exec(link)![1]!;
  const browser = createBrowser();
  const password = "a good password";
  await browser.post("/reset-password", { token, newPassword: password });
  await browser.post("/sign-in/email", { email, password });
  expect((await browser.get("/get-session")).body).toMatchObject({
    user: { role: "ADMIN" },
  });
  expect(await getActions()).toEqual(["ADMIN_CREATED"]);
});

it("hides a suspended doctor from patients at once, and shows them again (UI-15)", async () => {
  const { id: accountId, doctor } = await db.user.create({
    data: {
      name: "Amr Khaled",
      email: "amr@example.test",
      role: "DOCTOR",
      status: "APPROVED",
      doctor: {
        create: { licenseNumber: "EG-1", verificationStatus: "APPROVED" },
      },
    },
    include: { doctor: true },
  });
  const find = () => getPublicDoctor(doctor!.id);
  expect(await find()).not.toBeNull();
  await suspendAccount(actor, accountId);
  expect(await find()).toBeNull();
  await reactivateAccount(actor, accountId);
  expect(await find()).not.toBeNull();
});
