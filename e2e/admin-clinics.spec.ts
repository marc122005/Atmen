import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  makeOwner,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

test("a suspended clinic is closed for its owner right away", async ({
  page,
  browser,
}) => {
  test.slow();
  const messages = test.info().project.name === "ar" ? ar : en;
  const t = messages.adminClinics;
  const clinic = await makeOwner(page);
  await page.goto("/clinic");
  await expect(page).toHaveURL(/\/clinic$/);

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
  await admin.goto("/admin/clinics");
  const search = admin.getByRole("banner").getByRole("searchbox");
  const { licenseNumber } = await db.clinic.findUniqueOrThrow({
    where: { id: clinic.id },
  });
  await search.fill(licenseNumber);
  const rows = admin.getByRole("row");
  await expect(rows).toHaveCount(2);
  await rows.getByRole("button").click();
  await press(admin, t.suspend);
  const dialog = admin.getByRole("dialog", {
    name: t.suspendTitle.split("{name}")[0]!.trim(),
  });
  await dialog.getByLabel(messages.adminReason.label).fill("Many complaints");
  await dialog.getByRole("button", { name: t.suspend }).click();
  await expect(admin.getByText(t.suspended)).toBeVisible();

  await page.goto("/clinic");
  await page.waitForURL("/under-review");

  await rows.getByRole("button").click();
  await press(admin, t.reopen);
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: t.reopen })
    .click();
  await expect(admin.getByText(t.reopened)).toBeVisible();
  await page.goto("/clinic");
  await expect(page).toHaveURL(/\/clinic$/);

  // It fits on a phone.
  await admin.setViewportSize({ width: 375, height: 812 });
  expect(
    await admin.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await context.close();
});
