import { createHmac, randomInt, randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { db, deleteAccounts } from "./database";

export const PASSWORD = "correct horse";
export const digits = (length: number) =>
  Array.from({ length }, () => randomInt(10)).join("");

/** Empty from the start: the clean-up also runs when a test stops before its first line. */
let emails: string[] = [];
const newEmail = () => {
  const email = `e2e-${randomUUID()}@example.test`;
  emails.push(email);
  return email;
};

/** For an account that a test makes itself, so it is cleaned up too. */
export const trackEmail = (email: string) => void emails.push(email);

/** Gives each test its own accounts and address, and cleans up after it. */
export function setUpAccounts() {
  test.beforeEach(async ({ context }) => {
    emails = [];
    // Attempts are limited for each address, so every test comes from its own.
    await context.setExtraHTTPHeaders({
      "X-Forwarded-For": `198.51.${randomInt(256)}.${randomInt(256)}`,
    });
  });
  test.afterEach(() => deleteAccounts(emails));
  test.afterAll(() => db.$disconnect());
}

const messages = () => (test.info().project.name === "ar" ? ar : en);

/** The texts of the language this test runs in. */
export const texts = () => messages().auth;
export const uploadTexts = () => messages().fileUpload;

export const field = (
  page: Page,
  name: Exclude<keyof typeof en.auth.fields, "agreesToTerms">,
) => page.getByLabel(texts().fields[name].label, { exact: true });

export const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

export const chooseFile = (
  page: Page,
  content: string,
  file = { name: "license.pdf", mimeType: "application/pdf" },
) =>
  page
    .locator('input[type="file"]')
    .setInputFiles({ ...file, buffer: Buffer.from(content, "latin1") });

export async function addLicense(page: Page) {
  await field(page, "licenseNumber").fill(`E2E-${digits(10)}`);
  await chooseFile(page, "%PDF-1.4\n%%EOF\n");
  await expect(page.getByText(uploadTexts().done)).toBeVisible();
}

export async function startSignUp(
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

export async function finishSignUp(page: Page, email: string) {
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

export async function createPatient(page: Page) {
  const email = await startSignUp(page, "PATIENT");
  await field(page, "nationalId").fill(`2${digits(13)}`);
  await field(page, "phone").fill("01002219044");
  await field(page, "dateOfBirth").fill("1992-03-14");
  const user = await finishSignUp(page, email);
  await confirmEmail(email);
  return { email, user };
}

type AccountType = keyof typeof en.auth.accountTypes;

/** Fills in the sign-in page that is open, as one kind of account. */
export async function fillSignIn(
  page: Page,
  type: AccountType,
  email: string,
  password = PASSWORD,
) {
  const t = texts();
  await page.getByText(t.signIn.about[type]).click();
  await field(page, "email").fill(email);
  await field(page, "password").fill(password);
  await press(page, t.signIn.submit[type]);
}

/** With the account type that the account really has. Admins have a page of their own. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  const { role } = await db.user.findUniqueOrThrow({
    where: { email },
    select: { role: true },
  });
  if (role === "ADMIN") throw new Error("Admins sign in at /control-room");
  await page.goto("/sign-in");
  const type = role === "PATIENT" || role === "DOCTOR" ? role : "CLINIC";
  await fillSignIn(page, type, email, password);
}

/** A doctor who has asked for labs and scans. Doctors have no screen to ask from yet (phase 4). */
export async function askAsDoctor(patientId: string, name: string) {
  const email = newEmail();
  const { id: userId } = await db.user.create({
    data: {
      name,
      email,
      emailVerified: true,
      role: "DOCTOR",
      status: "APPROVED",
    },
  });
  const { id: granteeDoctorId } = await db.doctor.create({
    data: {
      userId,
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: "APPROVED",
    },
  });
  await db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId,
      requestedById: userId,
      scopes: ["LABS", "IMAGING"],
      purpose: "Checking your eyes",
      requestedDurationDays: 7,
    },
  });
  return messages().records.doctor.replace("{name}", name);
}

/** What an authenticator app shows (RFC 6238). */
export function createCode(key: string) {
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

/** Returns the key that `createCode` needs. Ends in the settings of their portal. */
export async function turnOnTwoStep(page: Page) {
  const t = texts();
  await page.goto("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, t.setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.setup.turnOn);
  await press(page, t.setup.finish);
  return key;
}

/** An approved doctor with two-step verification, signed in. */
export async function makeDoctor(page: Page) {
  const email = await startSignUp(page, "DOCTOR");
  await field(page, "specialtyId").click();
  await page.getByRole("option").first().click();
  await addLicense(page);
  const { id, doctor } = await finishSignUp(page, email);
  await db.user.update({
    where: { id },
    data: { emailVerified: true, status: "APPROVED" },
  });
  await db.doctor.update({
    where: { id: doctor!.id },
    data: { verificationStatus: "APPROVED" },
  });
  await signIn(page, email);
  await page.waitForURL("/doctor");
  const key = await turnOnTwoStep(page);
  await page.waitForURL("/doctor/settings");
  await page.goto("/doctor");
  return { email, key, userId: id, doctorId: doctor!.id };
}

/** The owner of an approved clinic with two branches, signed in. */
export async function makeOwner(page: Page) {
  const { email, user } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await db.user.update({
    where: { email },
    data: { role: "CLINIC_OWNER", twoFactorEnabled: true },
  });
  const { id: areaId } = await db.area.findFirstOrThrow();
  return db.clinic.create({
    data: {
      ownerUserId: user.id,
      nameAr: "عيادة القلب",
      nameEn: "Heart Clinic",
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: "APPROVED",
      members: {
        create: { userId: user.id, memberRole: "OWNER", status: "ACTIVE" },
      },
      branches: {
        create: [
          { name: "First branch", areaId, addressLine: "1 St", isMain: true },
          { name: "Second branch", areaId, addressLine: "2 St" },
        ],
      },
    },
  });
}
