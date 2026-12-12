import { createHmac, randomInt, randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { db, deleteAccounts } from "./database";

const PASSWORD = "correct horse";
const digits = (length: number) =>
  Array.from({ length }, () => randomInt(10)).join("");

let emails: string[];
const newEmail = () => {
  const email = `e2e-${randomUUID()}@example.test`;
  emails.push(email);
  return email;
};

test.beforeEach(async ({ context }) => {
  emails = [];
  // Attempts are limited for each address, so every test comes from its own.
  await context.setExtraHTTPHeaders({
    "X-Forwarded-For": `198.51.${randomInt(256)}.${randomInt(256)}`,
  });
});
test.afterEach(() => deleteAccounts(emails));
test.afterAll(() => db.$disconnect());

/** The texts of the language this test runs in. */
const texts = () => (test.info().project.name === "ar" ? ar : en).auth;

const field = (
  page: Page,
  name: Exclude<keyof typeof en.auth.fields, "agreesToTerms">,
) => page.getByLabel(texts().fields[name].label, { exact: true });

const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

async function startSignUp(
  page: Page,
  type: keyof typeof en.auth.accountTypes,
) {
  const t = texts();
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByText(t.signUp.about[type]).click();
  await field(page, "name").fill("Test Person");
  await field(page, "email").fill(email);
  await field(page, "newPassword").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  return email;
}

async function finishSignUp(page: Page, email: string) {
  const t = texts();
  await press(page, t.signUp.submit);
  await expect(
    page.getByRole("heading", { name: t.checkEmail.title }),
  ).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  return db.user.findUniqueOrThrow({
    where: { email },
    include: { patient: true, doctor: true, clinicsOwned: true },
  });
}

/** Stands in for opening the link in the email. */
const confirmEmail = (email: string) =>
  db.user.update({ where: { email }, data: { emailVerified: true } });

async function createPatient(page: Page) {
  const email = await startSignUp(page, "PATIENT");
  await field(page, "nationalId").fill(`2${digits(13)}`);
  await field(page, "phone").fill("01002219044");
  await field(page, "dateOfBirth").fill("1992-03-14");
  const user = await finishSignUp(page, email);
  await confirmEmail(email);
  return { email, user };
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await field(page, "email").fill(email);
  await field(page, "password").fill(password);
  await press(page, texts().signIn.submit.PATIENT);
}

/** What an authenticator app shows (RFC 6238). */
function createCode(key: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...key]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const bytes = (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const value = hash.readUInt32BE(hash.at(-1)! & 15) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

test("a patient creates an account and signs in", async ({ page }) => {
  const { email, user } = await createPatient(page);
  expect(user.patient).toMatchObject({ fullName: "Test Person" });

  await signIn(page, email, "wrong password");
  await expect(page.getByText(texts().errors.SIGN_IN_FAILED)).toBeVisible();
  await signIn(page, email);
  await page.waitForURL("/");
  const session = await page.request.get("/api/auth/get-session");
  expect(await session.json()).toMatchObject({ user: { email } });
});

test("a doctor creates an account", async ({ page }) => {
  const email = await startSignUp(page, "DOCTOR");
  await field(page, "specialtyId").click();
  await page.getByRole("option").first().click();
  await field(page, "licenseNumber").fill(`E2E-${digits(10)}`);
  const user = await finishSignUp(page, email);
  expect(user).toMatchObject({ role: "DOCTOR", status: "PENDING" });
  expect(user.doctor).not.toBeNull();
});

test("a clinic creates an account", async ({ page }) => {
  const email = await startSignUp(page, "CLINIC");
  await field(page, "clinicNameAr").fill("عيادة تجريبية");
  await field(page, "clinicNameEn").fill("Test Clinic");
  await field(page, "areaId").click();
  await page.getByRole("option").first().click();
  await field(page, "addressLine").fill("1 Test Street");
  await field(page, "licenseNumber").fill(`E2E-${digits(10)}`);
  const user = await finishSignUp(page, email);
  expect(user).toMatchObject({ role: "CLINIC_OWNER", status: "PENDING" });
  expect(user.clinicsOwned).toHaveLength(1);
});

test("a form with mistakes explains each one and sends nothing", async ({
  page,
}) => {
  const t = texts();
  let isSent = false;
  page.on("request", (request) => {
    isSent ||= request.url().includes("/api/auth/sign-up");
  });
  await page.goto("/sign-up");
  await field(page, "nationalId").fill("123");
  await press(page, t.signUp.submit);
  for (const name of [
    "name",
    "email",
    "nationalId",
    "phone",
    "dateOfBirth",
  ] as const) {
    await expect(page.getByText(t.fields[name].error)).toBeVisible();
    await expect(field(page, name)).toHaveAttribute("aria-invalid", "true");
  }
  await expect(page.getByText(t.fields.agreesToTerms.error)).toBeVisible();
  expect(isSent).toBe(false);
});

test("two-step verification is turned on and then asked for", async ({
  page,
}) => {
  const t = texts();
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/");

  await page.goto("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, t.setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.setup.turnOn);
  await expect(
    page.getByRole("heading", { name: t.setup.doneTitle }),
  ).toBeVisible();
  const backupCode = await page.locator("main li").first().innerText();

  await page.context().clearCookies({ name: /session|two_factor/ });
  await signIn(page, email);
  await page.waitForURL("/two-step");
  await page.getByLabel(t.fields.code.label).fill("000000");
  await press(page, t.twoStep.submit);
  await expect(page.getByText(t.errors.CODE_FAILED)).toBeVisible();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.twoStep.submit);
  await page.waitForURL("/");

  await page.context().clearCookies({ name: /session|two_factor/ });
  await signIn(page, email);
  await page.waitForURL("/two-step");
  await press(page, t.twoStep.useBackup);
  await field(page, "backupCode").fill(backupCode);
  await press(page, t.twoStep.submit);
  await page.waitForURL("/");
});

test("a forgotten password is replaced", async ({ page }) => {
  const t = texts();
  const { email, user } = await createPatient(page);
  await page.goto("/forgot-password");
  await field(page, "email").fill(email);
  await press(page, t.forgot.submit);
  await expect(page.getByText(email)).toBeVisible();

  // The link in the email opens this address.
  const { identifier } = await db.verification.findFirstOrThrow({
    where: { value: user.id },
  });
  const token = identifier.replace("reset-password:", "");
  await page.goto(
    `/api/auth/reset-password/${token}?callbackURL=%2Freset-password`,
  );
  await field(page, "newPassword").fill("another password");
  await field(page, "confirmPassword").fill("a different one");
  await press(page, t.reset.submit);
  await expect(page.getByText(t.fields.confirmPassword.error)).toBeVisible();
  await field(page, "confirmPassword").fill("another password");
  await press(page, t.reset.submit);
  await expect(page.getByText(t.signIn.passwordChanged)).toBeVisible();
  await signIn(page, email, "another password");
  await page.waitForURL("/");

  // It works once.
  await page.goto(
    `/api/auth/reset-password/${token}?callbackURL=%2Freset-password`,
  );
  await expect(page.getByText(t.reset.invalid)).toBeVisible();
});
