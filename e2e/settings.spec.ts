import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";
import sharp from "sharp";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createCode,
  createPatient,
  digits,
  field,
  PASSWORD,
  press,
  setUpAccounts,
  signIn,
  texts,
  uploadTexts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const settingsTexts = () =>
  (test.info().project.name === "ar" ? ar : en).settings;

/** A signed-in patient who is looking at their settings. */
async function openSettings(page: Page) {
  const { email, user } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await page.goto("/patient/settings");
  await expect(field(page, "name")).toHaveValue("Test Person");
  return { email, userId: user.id, patientId: user.patient!.id };
}

test("a patient changes their details and picture", async ({ page }) => {
  const { userId } = await openSettings(page);
  const t = settingsTexts();
  await expect(field(page, "phone")).toHaveValue("+201002219044");
  // The page never has the whole number.
  await expect(field(page, "nationalId")).toHaveValue("");

  const nationalId = `2${digits(13)}`;
  await field(page, "name").fill("Salma Hassan");
  await field(page, "nationalId").fill(nationalId);
  await page.getByLabel(t.profile.governorate).click();
  await page
    .getByRole("option", {
      name: (test.info().project.name === "ar" ? ar : en).governorates.GIZA,
      exact: true,
    })
    .click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 64, height: 64, channels: 3, background: "green" },
    })
      .png()
      .toBuffer(),
  });
  await expect(page.getByText(uploadTexts().done)).toBeVisible();
  await press(page, t.profile.save);

  await expect(page.getByText(t.profile.saved)).toBeVisible();
  await expect(
    page.getByRole("img", { name: t.profile.picture }),
  ).toBeVisible();
  await expect(page.locator("aside").getByText("Salma Hassan")).toBeVisible();
  await expect(field(page, "nationalId")).toHaveValue("");
  const patient = await db.patient.findUniqueOrThrow({ where: { userId } });
  expect(patient).toMatchObject({
    fullName: "Salma Hassan",
    governorate: "GIZA",
  });
  expect(patient.nationalIdEnc).toMatch(/^v1:/);

  // Nobody else can use the same number.
  const other = await db.user.create({
    data: {
      name: "Other",
      email: `${randomUUID()}@example.test`,
      role: "PATIENT",
    },
  });
  await db.patient.update({
    where: { id: patient.id },
    data: { nationalIdHash: null },
  });
  const { id } = await db.patient.create({
    data: {
      userId: other.id,
      createdById: other.id,
      mrn: `E2E-${randomUUID()}`,
      fullName: "Other",
      dateOfBirth: new Date("1992-03-14"),
      sex: "MALE",
      nationalIdHash: patient.nationalIdHash,
    },
  });
  try {
    await field(page, "nationalId").fill(nationalId);
    await press(page, t.profile.save);
    await expect(
      page.getByText(t.profile.problems.NATIONAL_ID_TAKEN),
    ).toBeVisible();
  } finally {
    await db.patient.delete({ where: { id } });
    await db.user.delete({ where: { id: other.id } });
  }
});

test("a patient turns two-step verification on and off", async ({ page }) => {
  await openSettings(page);
  const t = settingsTexts().security;
  const setup = texts().setup;
  const toggle = page.getByRole("switch", { name: t.twoStep.title });
  await expect(toggle).not.toBeChecked();

  await toggle.click();
  await page.waitForURL("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(texts().fields.code.label).fill(createCode(key));
  await press(page, setup.turnOn);
  await press(page, setup.finish);
  await page.waitForURL("/patient/settings");
  await expect(toggle).toBeChecked();

  await toggle.click();
  const dialog = page.getByRole("alertdialog", { name: t.turnOff.title });
  await field(page, "password").fill("wrong password");
  await press(page, t.turnOff.confirm);
  await expect(dialog.getByText(texts().errors.INVALID_PASSWORD)).toBeVisible();
  await field(page, "password").fill(PASSWORD);
  await press(page, t.turnOff.confirm);
  await expect(dialog).toBeHidden();
  await expect(toggle).not.toBeChecked();
});

test("a patient adds a passkey and removes it", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const { userId } = await openSettings(page);
  const t = settingsTexts().security.passkeys;
  const count = () => db.passkey.count({ where: { userId } });
  await expect(page.getByText(t.empty)).toBeVisible();
  await press(page, t.add);
  const remove = page.getByRole("button", {
    name: new RegExp(`^${t.remove.replace("{name}", "")}`),
  });
  await expect(remove).toBeVisible();
  expect(await count()).toBe(1);

  await remove.click();
  await press(page, t.confirm);
  await expect(page.getByText(t.empty)).toBeVisible();
  expect(await count()).toBe(0);
});

test("a patient signs out another device", async ({ page, browser }) => {
  const { email } = await openSettings(page);
  const t = settingsTexts().security.devices;
  const { storageState } = test.info().project.use;
  const other = await browser.newContext({
    storageState,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const otherPage = await other.newPage();
  await signIn(otherPage, email);
  await otherPage.waitForURL("/patient");

  await page.reload();
  await press(page, t.signOutOne.replace("{name}", "Safari · iPhone"));
  await expect(page.getByText("Safari · iPhone")).toBeHidden();
  await otherPage.goto("/patient");
  await otherPage.waitForURL("/sign-in");
  await other.close();
});

test("notifications and language are remembered", async ({ page }) => {
  const { userId } = await openSettings(page);
  const t = settingsTexts();
  const visits = page.getByRole("switch", {
    name: t.notifications.APPOINTMENT.title,
  });
  await expect(visits).toBeChecked();
  // A switch is only off for a moment while it saves, so this waits for the answer instead.
  const saved = page.waitForResponse(/notification\.setPreference/);
  await visits.click();
  await saved;
  await page.reload();
  await expect(visits).not.toBeChecked();
  for (const title of [t.notifications.medicine.title, t.privacy.ai.title])
    await expect(
      page.getByRole("switch", { name: new RegExp(title) }),
    ).toBeDisabled();

  const isArabic = test.info().project.name === "ar";
  const next = isArabic ? en : ar;
  await page
    .getByRole("region", { name: t.language.title })
    .getByRole("button", { name: isArabic ? "English" : "عربي" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: next.settings.title }),
  ).toBeVisible();
  await expect
    .poll(
      async () => (await db.user.findUnique({ where: { id: userId } }))?.locale,
    )
    .toBe(isArabic ? "en" : "ar");
});

test("a card that can't load says so and can try again", async ({ page }) => {
  await openSettings(page);
  const t = settingsTexts();
  await page.route("**/api/trpc/**", (route) => route.abort());
  await page.reload();
  const card = page.getByRole("region", { name: t.notifications.title });
  // Failed requests are tried again a few times first.
  await expect(card.getByText(t.loadFailed)).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/api/trpc/**");
  await card.getByRole("button", { name: t.retry }).click();
  await expect(
    card.getByRole("switch", { name: t.notifications.APPOINTMENT.title }),
  ).toBeVisible();
});
