import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, press, setUpAccounts, signIn } from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const cardTexts = () => messages().emergencyCard;

const choose = async (page: Page, label: string, option: string) => {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

async function openCard(page: Page) {
  const { email, user } = await createPatient(page);
  const patientId = user.patient!.id;
  await db.medicalRecord.create({
    data: {
      patientId,
      createdById: user.id,
      type: "ALLERGY",
      scope: "ALLERGIES",
      source: "PATIENT_UPLOAD",
      title: "Penicillin",
      occurredAt: new Date("2026-03-10T10:00:00Z"),
      allergy: {
        create: {
          allergen: "Penicillin",
          category: "DRUG",
          severity: "SEVERE",
        },
      },
    },
  });
  await signIn(page, email);
  await page.waitForURL("/patient");
  await page.goto("/patient/emergency-card");
  return patientId;
}

async function fillCard(page: Page) {
  const t = cardTexts();
  await press(page, t.empty.create);
  await choose(page, t.bloodType, t.bloodTypes.O_POS);
  await page.getByLabel(t.conditions, { exact: true }).fill("High cholesterol");
  await press(page, t.form.add);
  await page.getByLabel(t.form.name, { exact: true }).fill("Ahmed Hassan");
  await page.getByLabel(t.form.relationship, { exact: true }).fill("Husband");
  await page.getByLabel(t.form.phone, { exact: true }).fill("0100 221 9044");
  await press(page, t.form.save);
  await expect(page.getByText(t.saved)).toBeVisible();
}

test("a patient makes an emergency card, changes it and prints it", async ({
  page,
}) => {
  const patientId = await openCard(page);
  const t = cardTexts();

  // A contact without a phone number isn't saved.
  await press(page, t.empty.create);
  await press(page, t.form.add);
  await press(page, t.form.save);
  await expect(page.getByText(t.form.phoneError)).toBeVisible();
  await press(page, messages().records.close);
  await fillCard(page);

  const details = page.getByRole("region", { name: t.details });
  for (const text of [t.bloodTypes.O_POS, "Penicillin", "High cholesterol"])
    await expect(details).toContainText(text);
  await expect(page.getByText("+20 100 221 9044")).toBeVisible();
  await expect(page.getByRole("img", { name: t.qr })).toBeVisible();

  await press(page, t.edit);
  await press(page, t.form.remove.replace("{number}", "1"));
  await choose(page, t.organDonor, t.yesNo.true);
  await press(page, t.form.save);
  await expect(page.getByText(t.contacts.empty)).toBeVisible();
  await expect(details).toContainText(t.yesNo.true);

  // The print window itself belongs to the browser.
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-printed", "");
  });
  await press(page, t.print);
  await expect(page.locator("body[data-printed]")).toBeAttached();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("img", { name: t.qr })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.edit })).toBeHidden();
  expect(
    await db.auditLog.count({
      where: { patientId, action: "RECORD_EXPORTED" },
    }),
  ).toBe(1);
});

test("a patient downloads the card in wallet size", async ({ page }) => {
  await openCard(page);
  await fillCard(page);
  const downloading = page.waitForEvent("download");
  await press(page, cardTexts().wallet.download);
  const file = await downloading;
  // Nothing personal in the name.
  expect(file.suggestedFilename()).toMatch(
    /^atmen-emergency-card-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe(
    "%PDF-",
  );
});

test("a card that can't load can be tried again", async ({ page }) => {
  let isBroken = true;
  // Requests from one page go together, so the card may not be the first in the address.
  await page.route(/\/api\/trpc\/[^?]*emergencyCard\.get/, (route) =>
    isBroken ? route.abort() : route.continue(),
  );
  await openCard(page);
  const retry = page.getByRole("button", { name: messages().settings.retry });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  isBroken = false;
  await retry.click();
  await expect(page.getByText(cardTexts().empty.title)).toBeVisible();
});
