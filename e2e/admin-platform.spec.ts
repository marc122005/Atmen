import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, press, setUpAccounts, signIn } from "./accounts";
import { db } from "./database";

setUpAccounts();

/** Saves the settings as they are: they count for everyone, so a change would break other tests. */
test("the overview, security and settings show real numbers", async ({
  page,
}) => {
  test.slow();
  const messages = test.info().project.name === "ar" ? ar : en;
  const t = messages.adminPlatform;
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await db.user.update({
    where: { email },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });

  await page.goto("/admin");
  await expect(page.getByText(t.health.working)).toBeVisible();
  await page.goto("/admin/security");
  await expect(page.getByText("v1", { exact: true })).toBeVisible();
  await expect(page.getByText(t.security.you)).toBeVisible();
  await page.goto("/admin/settings");
  await expect(
    page.getByRole("switch", { name: t.settings.patientSignUp.title }),
  ).toBeChecked();
  await press(page, t.settings.save);
  await expect(page.getByText(t.settings.saved)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ["/admin", "/admin/security", "/admin/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  }
});
