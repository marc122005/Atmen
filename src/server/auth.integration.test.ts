import { describe, expect, it } from "vitest";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-/;
const IN_AN_HOUR = () => new Date(Date.now() + 3_600_000);

/** Better Auth writes through our own column names, so each of its tables is tried for real. */
describe("Better Auth on our tables", () => {
  const createUser = async () => {
    const { internalAdapter } = await auth.$context;
    return internalAdapter.createUser(
      {
        name: "Test Patient",
        email: "patient@example.test",
        emailVerified: false,
        role: "PATIENT",
      },
      { method: "email-password" },
    );
  };

  it("creates a user with a uuid v7 and a pending status", async () => {
    const { id } = await createUser();
    expect(id).toMatch(UUID_V7);
    const user = await db.user.findUniqueOrThrow({ where: { id } });
    expect(user).toMatchObject({
      role: "PATIENT",
      status: "PENDING",
      locale: "ar",
      twoFactorEnabled: false,
      phoneEnc: null,
    });
  });

  it("refuses a user without a role", async () => {
    const { internalAdapter } = await auth.$context;
    await expect(
      internalAdapter.createUser(
        {
          name: "No Role",
          email: "norole@example.test",
          emailVerified: false,
        },
        { method: "email-password" },
      ),
    ).rejects.toThrow();
    expect(await db.user.count()).toBe(0);
  });

  it("opens a session and finds it again by its token", async () => {
    const { internalAdapter } = await auth.$context;
    const user = await createUser();
    const session = await internalAdapter.createSession(user.id);
    expect(session.id).toMatch(UUID_V7);
    const found = await internalAdapter.findSession(session.token);
    expect(found?.user.id).toBe(user.id);
    expect(found?.session.activeClinicId).toBeNull();
  });

  it("writes accounts, verifications, two factors and passkeys", async () => {
    const { internalAdapter, adapter } = await auth.$context;
    const user = await createUser();
    await internalAdapter.createAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: "not-a-real-hash",
    });
    await internalAdapter.createVerificationValue({
      identifier: "test",
      value: "test",
      expiresAt: IN_AN_HOUR(),
    });
    await adapter.create({
      model: "twoFactor",
      data: { userId: user.id, secret: "test", backupCodes: "test" },
    });
    await adapter.create({
      model: "passkey",
      data: {
        userId: user.id,
        publicKey: "test",
        credentialID: "test",
        counter: 0,
        deviceType: "singleDevice",
        backedUp: false,
        createdAt: new Date(),
      },
    });

    expect(await db.account.count()).toBe(1);
    expect(await db.verification.count()).toBe(1);
    expect(await db.twoFactor.findFirstOrThrow()).toMatchObject({
      verified: true,
      failedVerificationCount: 0,
      lockedUntil: null,
    });
    expect(await db.passkey.count()).toBe(1);

    // Deleting a user leaves no way to sign in behind.
    await db.user.delete({ where: { id: user.id } });
    expect(await db.account.count()).toBe(0);
    expect(await db.twoFactor.count()).toBe(0);
    expect(await db.passkey.count()).toBe(0);
  });

  it("never lets a sign-up request choose its own role, status or phone", async () => {
    const { additionalFields } = auth.options.user;
    for (const field of Object.values(additionalFields)) {
      expect(field.input).toBe(false);
    }
    expect(auth.options.session.additionalFields.activeClinicId.input).toBe(
      false,
    );
  });
});
