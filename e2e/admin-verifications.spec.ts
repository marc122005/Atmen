import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  addLicense,
  createPatient,
  field,
  finishSignUp,
  press,
  setUpAccounts,
  signIn,
  startSignUp,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

test("a new doctor gets in once an admin approves the license, and out when it is revoked", async ({
  page,
  browser,
}) => {
  test.slow();
  const messages = test.info().project.name === "ar" ? ar : en;
  const t = messages.adminVerifications;
  const { underReview, rejected } = messages.portals;

  const email = await startSignUp(page, "DOCTOR");
  await field(page, "specialtyId").click();
  await page.getByRole("option").first().click();
  await addLicense(page);
  await finishSignUp(page, email);
  await db.user.update({ where: { email }, data: { emailVerified: true } });
  await signIn(page, email);
  await page.waitForURL("/two-step/setup");
  const { doctor } = await db.user.update({
    where: { email },
    data: { twoFactorEnabled: true },
    include: { doctor: true },
  });
  await page.goto("/start");
  await expect(
    page.getByRole("heading", { name: underReview.title }),
  ).toBeVisible();

  const { locale, baseURL } = test.info().project.use;
  const context = await browser.newContext({ locale, baseURL });
  await context.addCookies(
    (await page.context().cookies()).filter(
      ({ name }) => name === "NEXT_LOCALE",
    ),
  );
  const admin = await context.newPage();
  const account = await createPatient(admin);
  await signIn(admin, account.email);
  await admin.waitForURL("/patient");
  await db.user.update({
    where: { email: account.email },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });
  await admin.goto("/admin/verifications");
  await admin
    .getByRole("banner")
    .getByRole("searchbox")
    .fill(doctor!.licenseNumber);
  await expect(admin.getByText(email)).toBeVisible();
  // A browser without a screen downloads a PDF instead of showing it.
  const opened = admin
    .waitForEvent("popup")
    .then((tab) => tab.waitForEvent("download"));
  await press(admin, t.open);
  expect(await (await opened).failure()).toBeNull();

  await press(admin, t.approveDoctor);
  await admin
    .getByRole("alertdialog")
    .getByRole("button", { name: t.approve, exact: true })
    .click();
  await expect(admin.getByText(t.done.APPROVED)).toBeVisible();

  await page.goto("/under-review");
  await page.waitForURL("/doctor");
  const profile = `/doctors/${doctor!.id}`;
  expect((await page.request.get(profile)).status()).toBe(200);

  await press(admin, t.status.APPROVED);
  await expect(admin.getByText(email)).toBeVisible();
  await press(admin, t.revoke);
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("button", { name: t.revoke, exact: true }).click();
  await expect(dialog.getByText(messages.adminReason.error)).toBeVisible();
  await dialog
    .getByLabel(messages.adminReason.label)
    .fill("The license has ended");
  await dialog.getByRole("button", { name: t.revoke, exact: true }).click();
  await expect(admin.getByText(t.done.REVOKED)).toBeVisible();

  await page.goto("/doctor");
  await page.waitForURL("/under-review");
  await expect(
    page.getByRole("heading", { name: rejected.title }),
  ).toBeVisible();
  await expect(page.getByText("The license has ended")).toBeVisible();
  expect((await page.request.get(profile)).status()).toBe(404);

  // It fits on a phone.
  await admin.setViewportSize({ width: 375, height: 812 });
  await admin.goto("/admin/verifications");
  await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
  expect(
    await admin.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await context.close();
});
