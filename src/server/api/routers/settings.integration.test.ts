import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  catchEmails,
  createBrowser,
  signUpBody,
} from "~/server/test/auth-client";
import { signUp } from "~/server/test/callers";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();

beforeEach(() => {
  clearAttempts();
  catchEmails();
});
afterEach(() => vi.unstubAllGlobals());

const EMAIL = "patient@example.test";
const signInAgain = async () => {
  const browser = createBrowser({ "User-Agent": "Another browser" });
  await browser.post("/sign-in/email", {
    email: EMAIL,
    password: signUpBody().password,
  });
  return browser;
};

describe("the settings", () => {
  it("are only for people who are signed in, and the profile only for patients", async () => {
    const nobody = createCaller(
      await createTRPCContext({ headers: new Headers() }),
    );
    for (const request of [
      nobody.patient.profile.get(),
      nobody.account.security(),
      nobody.account.signOutOtherDevices(),
      nobody.notification.preferences(),
    ])
      await expect(request).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const { userId, call } = await signUp(EMAIL);
    expect(await (await call()).patient.profile.get()).toMatchObject({
      email: EMAIL,
      maskedNationalId: "2920314•••••••",
    });
    await db.user.update({
      where: { id: userId },
      data: { role: "DOCTOR", twoFactorEnabled: true },
    });
    await expect((await call()).patient.profile.get()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("can't be changed through Better Auth, which would skip our checks", async () => {
    const { userId, browser } = await signUp(EMAIL);
    const { status } = await browser.post("/update-user", { name: "Changed" });
    expect(status).toBe(404);
    expect(
      await db.user.findUniqueOrThrow({ where: { id: userId } }),
    ).toMatchObject({ name: "Test" });
  });
});

describe("signed-in devices", () => {
  it("are listed without their tokens", async () => {
    const { call } = await signUp(EMAIL);
    await signInAgain();
    const { sessions } = await (await call()).account.security();
    expect(
      sessions.map(({ userAgent, isCurrent }) => [userAgent, isCurrent]).sort(),
    ).toEqual([
      ["Another browser", false],
      ["Test browser", true],
    ]);
    for (const { token } of await db.session.findMany())
      expect(JSON.stringify(sessions)).not.toContain(token);
  });

  it("can be signed out one by one or all together", async () => {
    const { call, browser } = await signUp(EMAIL);
    const second = await signInAgain();
    const api = await call();
    const { sessions } = await api.account.security();
    const { id } = sessions.find(({ isCurrent }) => !isCurrent)!;
    await api.account.signOutDevice({ sessionId: id });
    expect(await second.isSignedIn()).toBe(false);

    const others = [await signInAgain(), await signInAgain()];
    await api.account.signOutOtherDevices();
    for (const device of others) expect(await device.isSignedIn()).toBe(false);
    expect(await browser.isSignedIn()).toBe(true);
  });

  it("of someone else stay signed in", async () => {
    const other = await signUp("other@example.test");
    const { call } = await signUp(EMAIL);
    const session = await db.session.findFirstOrThrow({
      where: { userId: other.userId },
    });
    const api = await call();
    await expect(
      api.account.signOutDevice({ sessionId: session.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await api.account.signOutOtherDevices();
    expect(await other.browser.isSignedIn()).toBe(true);
  });
});

describe("notification preferences", () => {
  it("are on until someone turns them off, only for themselves", async () => {
    const other = await signUp("other@example.test");
    const { call } = await signUp(EMAIL);
    const api = await call();
    const allOn = {
      APPOINTMENT: true,
      CONSENT: true,
      PAYMENT: true,
      AI: true,
      SYSTEM: true,
    };
    expect(await api.notification.preferences()).toEqual(allOn);

    await api.notification.setPreference({ type: "AI", enabled: false });
    expect(await api.notification.preferences()).toEqual({
      ...allOn,
      AI: false,
    });
    expect(await (await other.call()).notification.preferences()).toEqual(
      allOn,
    );

    await api.notification.setPreference({ type: "AI", enabled: true });
    expect(await api.notification.preferences()).toEqual(allOn);
  });

  it("never turn off security alerts (JOB-06)", async () => {
    const api = await (await signUp(EMAIL)).call();
    for (const type of ["SECURITY", "BREAK_GLASS"])
      await expect(
        api.notification.setPreference({ type: type as "AI", enabled: false }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await db.notificationPreference.count()).toBe(0);
  });
});
