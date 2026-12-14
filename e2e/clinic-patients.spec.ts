import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  digits,
  makeOwner,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

test("a clinic registers someone, who links their own account", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = messages().clinicPatients;
  const clinic = await makeOwner(page);
  const clinicName = messages() === ar ? clinic.nameAr : clinic.nameEn;

  // Someone who has an account already, in their own browser.
  const context = await browser.newContext({
    storageState: await page
      .context()
      .storageState()
      .then(({ cookies }) => ({
        cookies: cookies.filter(({ name }) => !name.includes("session")),
        origins: [],
      })),
    extraHTTPHeaders: { "X-Forwarded-For": `198.51.100.${digits(2)}` },
  });
  const phone = await context.newPage();
  const { email, user } = await createPatient(phone);

  await page.goto("/clinic/patients");
  await press(page, t.register.submit);
  await expect(page.getByText(t.form.phoneError)).toBeVisible();
  await page.getByLabel(t.form.name, { exact: true }).fill("Salma Hassan");
  await page.getByLabel(t.form.phone, { exact: true }).fill("0100 221 9044");
  await page.getByLabel(t.form.sex, { exact: true }).click();
  await page.getByRole("option").first().click();
  await page.getByLabel(t.form.allergies, { exact: true }).fill("Penicillin");
  // Test accounts share one phone number, so this makes the account the only match.
  const dateOfBirth = new Date(
    Date.UTC(1940, 0, 1 + Number(digits(4)) + Number(digits(3))),
  );
  await db.patient.update({
    where: { userId: user.id },
    data: { dateOfBirth },
  });
  await page
    .getByLabel(t.form.dateOfBirth, { exact: true })
    .fill(dateOfBirth.toISOString().slice(0, 10));
  await press(page, t.register.submit);
  await expect(
    page.getByText(t.register.done.replace("{name}", "Salma Hassan")),
  ).toBeVisible();
  const row = page.getByRole("row", { name: /Salma Hassan/ });
  await expect(row.getByText(t.link.ASKED)).toBeVisible();

  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });

  const tLink = messages().access.clinicLink;
  await signIn(phone, email);
  await phone.waitForURL("/patient");
  await phone.goto("/patient/access");
  await expect(
    phone.getByRole("heading", {
      name: tLink.title.replace("{name}", clinicName),
    }),
  ).toBeVisible();
  await press(phone, tLink.accept);
  await expect(
    phone.getByText(tLink.accepted.replace("{name}", clinicName)),
  ).toBeVisible();
  await context.close();

  await page.reload();
  await expect(row.getByText(t.link.LINKED)).toBeVisible();
  const search = page.getByRole("searchbox").first();
  await search.fill("nobody");
  await expect(page.getByText(t.noMatch)).toBeVisible();
  await search.fill("01002219044");
  await row.getByRole("button").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(t.linking.LINKED)).toBeVisible();
  await expect(sheet.getByLabel(t.form.allergies, { exact: true })).toHaveValue(
    "Penicillin",
  );
  await sheet.getByLabel(t.form.name, { exact: true }).fill("Salma H.");
  await press(page, t.edit.submit);
  await expect(
    page.getByText(t.edit.done.replace("{name}", "Salma H.")),
  ).toBeVisible();
});
