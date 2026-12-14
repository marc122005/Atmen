import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, press, setUpAccounts, signIn } from "./accounts";
import { db } from "./database";

setUpAccounts();

test("suspending an account signs it out everywhere", async ({
  page,
  browser,
}) => {
  test.slow();
  const messages = test.info().project.name === "ar" ? ar : en;
  const t = messages.adminUsers;
  const person = await createPatient(page);
  await signIn(page, person.email);
  await page.waitForURL("/patient");

  const context = await browser.newContext({
    storageState: test.info().project.use.storageState,
  });
  const admin = await context.newPage();
  const account = await createPatient(admin);
  await signIn(admin, account.email);
  await admin.waitForURL("/patient");
  await db.user.update({
    where: { email: account.email },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });
  await admin.goto("/admin/users");
  await admin.getByRole("banner").getByRole("searchbox").fill(person.email);
  const rows = admin.getByRole("row");
  await expect(rows).toHaveCount(2 + 7);
  await admin.getByRole("button", { name: "Test Person" }).click();
  const sheet = admin.getByRole("dialog");
  await expect(sheet.getByText(person.email)).toBeVisible();
  // Never in the address (PRIV-05).
  expect(admin.url()).toMatch(/\/admin\/users$/);

  await press(admin, t.suspend);
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: t.suspend })
    .click();
  await expect(admin.getByText(t.done.suspend)).toBeVisible();
  await page.goto("/patient");
  await page.waitForURL("/sign-in");

  await admin.getByRole("button", { name: "Test Person" }).click();
  await press(admin, t.reactivate);
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: t.reactivate })
    .click();
  await expect(admin.getByText(t.done.reactivate)).toBeVisible();
  await signIn(page, person.email);
  await page.waitForURL("/patient");

  // It fits on a phone.
  await admin.setViewportSize({ width: 375, height: 812 });
  expect(
    await admin.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await context.close();
});
