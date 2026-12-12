import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "~/server/db";
import { clearAttempts, MAX_ATTEMPTS } from "~/server/lib/ratelimit";
import {
  catchEmails,
  createBrowser,
  type SentEmail,
} from "~/server/test/auth-client";
import { setupTestDatabase } from "~/server/test/database";

vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

const PASSWORD = "correct horse";
let emails: SentEmail[];
beforeEach(() => {
  clearAttempts();
  emails = catchEmails();
});
afterEach(() => vi.unstubAllGlobals());

const from = (ip: string) => createBrowser({ "X-Forwarded-For": ip });
const ATTEMPTS = Array.from({ length: MAX_ATTEMPTS }, (_, index) => index);

async function createAccount(email: string) {
  await from("198.51.100.200").post("/sign-up/email", {
    name: "Test",
    email,
    password: PASSWORD,
    accountType: "PATIENT",
  });
  return db.user.update({ where: { email }, data: { emailVerified: true } });
}

const signIn = (
  email: string,
  password = PASSWORD,
  browser = from("203.0.113.7"),
) => browser.post("/sign-in/email", { email, password });

describe("attempt limits (AUTH-07)", () => {
  it("refuses the sixth sign-in to one account, from anywhere", async () => {
    await createAccount("a@example.test");
    for (const index of ATTEMPTS) {
      const browser = from(`203.0.113.${index}`);
      expect(
        (await signIn("A@example.test", "wrong password", browser)).status,
      ).toBe(401);
    }
    // Even with the right password, and it says nothing about it.
    const blocked = await signIn(
      "a@example.test",
      PASSWORD,
      from("203.0.113.99"),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      code: "TOO_MANY_ATTEMPTS",
      message: "حاولت مرات كتير. استنى 15 دقيقة وجرّب تاني.",
    });
    expect(await db.session.count()).toBe(0);
  });

  it("refuses the sixth sign-in from one address, to any account", async () => {
    await createAccount("a@example.test");
    for (const index of ATTEMPTS)
      await signIn(`nobody${index}@example.test`, "wrong password");
    expect((await signIn("a@example.test")).status).toBe(429);
    const elsewhere = from("203.0.113.8");
    expect((await signIn("a@example.test", PASSWORD, elsewhere)).status).toBe(
      200,
    );
  });

  it("answers in the language being used", async () => {
    const browser = createBrowser();
    browser.cookies.set("NEXT_LOCALE", "en");
    for (const index of ATTEMPTS)
      await signIn("a@example.test", `wrong ${index}`, browser);
    expect((await signIn("a@example.test", "x", browser)).body).toMatchObject({
      message: "Too many attempts. Wait 15 minutes, then try again.",
    });
  });

  it("lets a whole clinic sign in from one address", async () => {
    await createAccount("a@example.test");
    for (let person = 0; person < MAX_ATTEMPTS * 2; person++)
      expect((await signIn("a@example.test")).status).toBe(200);
  });

  it("limits codes for each person", async () => {
    const { id } = await createAccount("a@example.test");
    const setup = createBrowser();
    await signIn("a@example.test", PASSWORD, setup);
    await setup.post("/two-factor/enable", { password: PASSWORD });
    await db.twoFactor.updateMany({ data: { verified: true } });
    await db.user.update({ where: { id }, data: { twoFactorEnabled: true } });

    const tryCode = async () => {
      // A new sign-in each time, so only the person is the same.
      const browser = createBrowser();
      await signIn("a@example.test", PASSWORD, browser);
      return browser.post("/two-factor/verify-totp", { code: "000000" });
    };
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)
      expect((await tryCode()).status).toBe(401);
    expect((await tryCode()).status).toBe(429);
  });

  it.each(["/request-password-reset", "/send-verification-email"])(
    "stops %s from filling someone's inbox",
    async (path) => {
      await createAccount("a@example.test");
      await db.user.updateMany({ data: { emailVerified: false } });
      clearAttempts();
      emails.length = 0;
      for (const index of ATTEMPTS)
        await from(`203.0.113.${index}`).post(path, {
          email: "a@example.test",
        });
      const blocked = await from("203.0.113.99").post(path, {
        email: "a@example.test",
      });
      expect(blocked.status).toBe(429);
      expect(emails).toHaveLength(MAX_ATTEMPTS);
    },
  );

  it("limits new accounts and reset links from one address", async () => {
    const browser = createBrowser();
    const signUp = (index: number) =>
      browser.post("/sign-up/email", {
        name: "Test",
        email: `new${index}@example.test`,
        password: PASSWORD,
        accountType: "PATIENT",
      });
    const reset = () =>
      browser.post("/reset-password", {
        token: "guess",
        newPassword: PASSWORD,
      });
    for (const index of ATTEMPTS) {
      expect((await signUp(index)).status).toBe(200);
      expect((await reset()).status).toBe(400);
    }
    expect((await signUp(99)).status).toBe(429);
    expect((await reset()).status).toBe(429);
    expect(await db.user.count()).toBe(MAX_ATTEMPTS);
  });
});
