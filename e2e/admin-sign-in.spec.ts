import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createCode,
  createPatient,
  field,
  PASSWORD,
  press,
  setUpAccounts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const PATH = "/control-room";

test("an admin only gets in with two steps, from a page nothing links to", async ({
  page,
}) => {
  test.slow();
  const { auth: t, portals } = test.info().project.name === "ar" ? ar : en;
  for (const path of ["/", "/sign-in", "/sign-up", "/doctors"])
    expect(await (await page.request.get(path)).text()).not.toContain(PATH);

  const { email } = await createPatient(page);
  await db.user.update({ where: { email }, data: { role: "ADMIN" } });
  const fill = async (password: string, code: string) => {
    await page.getByLabel(t.admin.email).fill(email);
    await page.getByLabel(t.fields.password.label).fill(password);
    await page.getByLabel(t.admin.code).fill(code);
    await press(page, t.admin.submit);
  };

  await page.goto(PATH);
  await expect(page.locator("meta[name=robots]")).toHaveAttribute(
    "content",
    /noindex/,
  );
  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });

  await fill("not the password", "");
  await expect(page.getByText(t.errors.SIGN_IN_FAILED)).toBeVisible();

  // The password alone only leads to setting up the second step.
  await fill(PASSWORD, "");
  await page.waitForURL("/two-step/setup");
  await page.goto("/admin");
  await page.waitForURL("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, t.setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.setup.turnOn);
  await press(page, t.setup.finish);
  await page.waitForURL("/admin");
  await press(page, portals.signOut);
  await page.waitForURL("/sign-in");

  await page.goto(PATH);
  await fill(PASSWORD, "");
  await expect(page.getByText(t.fields.code.error)).toBeVisible();
  await page.goto("/admin");
  await page.waitForURL("/sign-in");
  await page.goto(PATH);
  await fill(PASSWORD, createCode(key));
  await page.waitForURL("/admin");
});
