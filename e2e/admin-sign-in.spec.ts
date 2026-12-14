import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createCode,
  createPatient,
  PASSWORD,
  press,
  setUpAccounts,
  turnOnTwoStep,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const PATH = "/control-room";

test("an admin gets in from a page nothing links to, with a code once two steps are on", async ({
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

  await fill(PASSWORD, "");
  await page.waitForURL("/admin");
  const key = await turnOnTwoStep(page);
  await page.waitForURL("/admin/settings");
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
