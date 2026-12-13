import { type Browser, expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  addLicense,
  createCode,
  createPatient,
  field,
  finishSignUp,
  PASSWORD,
  press,
  setUpAccounts,
  signIn,
  startSignUp,
  texts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const withMinutes = (text: string) => text.replace("{minutes}", "60");

/** A patient with a card. Returns where its QR code leads. */
async function makeCard(page: Page) {
  const { email, user } = await createPatient(page);
  const patientId = user.patient!.id;
  // A normal record, which must never show up.
  await db.medicalRecord.create({
    data: {
      patientId,
      createdById: user.id,
      type: "DIAGNOSIS",
      scope: "DIAGNOSES",
      source: "PATIENT_UPLOAD",
      title: "Not on the card",
      occurredAt: new Date("2026-03-10T10:00:00Z"),
      diagnosis: {
        create: { name: "Not on the card", clinicalStatus: "ACTIVE" },
      },
    },
  });
  await signIn(page, email);
  await page.waitForURL("/patient");
  await page.goto("/patient/emergency-card");
  const t = messages().emergencyCard;
  await press(page, t.empty.create);
  await page.getByLabel(t.conditions, { exact: true }).fill("High cholesterol");
  await press(page, t.form.save);
  await expect(page.getByText(t.saved)).toBeVisible();
  // What the QR code on the page has in it.
  const card = await page.request.get("/api/trpc/emergencyCard.get");
  const path = /\/e\/[\w-]+/.exec(await card.text())![0];
  return { patientId, userId: user.id, path };
}

/** An approved doctor with two-step verification, signed out again. */
async function makeDoctor(page: Page) {
  const t = texts();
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
  await page.waitForURL("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, t.setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.setup.turnOn);
  await press(page, t.setup.finish);
  await page.waitForURL("/doctor");
  await page.context().clearCookies({ name: /session/ });
  return { email, key };
}

async function newPage(browser: Browser) {
  const { storageState } = test.info().project.use;
  const context = await browser.newContext({
    storageState,
    baseURL: "http://localhost:3000",
    extraHTTPHeaders: { "X-Forwarded-For": "198.51.100.9" },
  });
  return context.newPage();
}

test("a doctor scans a card, signs in, gives a reason and sees only the card", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = messages().breakGlass;
  const tCard = messages().emergencyCard;
  const { patientId, userId, path } = await makeCard(page);

  // Not for patients, not even their own.
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: t.notAllowed.title }),
  ).toBeVisible();

  const doctorPage = await newPage(browser);
  const { email, key } = await makeDoctor(doctorPage);
  await doctorPage.goto(path);
  await expect(doctorPage.getByText(t.signIn.body)).toBeVisible();
  await doctorPage.getByRole("link", { name: t.signIn.action }).click();
  await doctorPage.waitForURL("/sign-in");
  await field(doctorPage, "email").fill(email);
  await field(doctorPage, "password").fill(PASSWORD);
  await press(doctorPage, texts().signIn.submit.PATIENT);
  await doctorPage.waitForURL("/two-step");
  await doctorPage.getByLabel(texts().fields.code.label).fill(createCode(key));
  await press(doctorPage, texts().twoStep.submit);
  await doctorPage.waitForURL(path);

  const open = withMinutes(t.open);
  await press(doctorPage, open);
  await expect(doctorPage.getByText(t.reasonError)).toBeVisible();
  // Doctors scan with a phone.
  await doctorPage.setViewportSize({ width: 390, height: 844 });
  await doctorPage.getByLabel(t.reason).fill("Unconscious patient");
  await press(doctorPage, open);
  const details = doctorPage.getByRole("region", { name: tCard.details });
  await expect(details).toContainText("High cholesterol");
  await expect(doctorPage.getByText("Not on the card")).toHaveCount(0);

  // Still open after a reload, without a new reason.
  await doctorPage.reload();
  await expect(details).toContainText("High cholesterol");
  expect(await db.breakGlassAccess.count({ where: { patientId } })).toBe(1);
  expect(
    await db.notification.count({ where: { userId, channel: "IN_APP" } }),
  ).toBe(1);

  // An hour later.
  await db.breakGlassAccess.updateMany({
    where: { patientId },
    data: {
      startedAt: new Date(Date.now() - 3_600_000),
      expiresAt: new Date(Date.now() + 4_000),
    },
  });
  await doctorPage.reload();
  await expect(doctorPage.getByText(t.ended)).toBeVisible({ timeout: 15_000 });
  await expect(details).toBeHidden();

  // The patient can read about it.
  await page.goto("/patient/access");
  await expect(
    page.getByRole("region", { name: messages().access.log.title }),
  ).toContainText("Test Person");
  await doctorPage.context().close();
});

test("a code that isn't real shows nothing to a doctor", async ({ page }) => {
  const t = messages().breakGlass;
  const { email, key } = await makeDoctor(page);
  await signIn(page, email);
  await page.waitForURL("/two-step");
  await page.getByLabel(texts().fields.code.label).fill(createCode(key));
  await press(page, texts().twoStep.submit);
  await page.waitForURL("/doctor");
  await page.goto("/e/AAAAAAAAAAAAAAAAAAAAAA");
  await expect(
    page.getByRole("heading", { name: t.notFound.title }),
  ).toBeVisible();
});
