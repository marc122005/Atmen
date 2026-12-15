import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { field, makeOwner, press, setUpAccounts } from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

test("an owner sets up two branches, and switches between them", async ({
  page,
}) => {
  test.slow();
  const t = messages().clinicSettings;
  const { switcher } = messages().portals;
  const { id: clinicId } = await makeOwner(page);
  await page.goto("/clinic/settings");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: messages() === ar ? "عيادة القلب" : "Heart Clinic",
    }),
  ).toBeVisible();

  const details = page.getByRole("region", { name: t.details.title });
  await details.getByLabel(t.phone, { exact: true }).fill("call us");
  await press(page, t.details.save);
  await expect(details.getByText(t.phoneError)).toBeVisible();
  await details.getByLabel(t.phone, { exact: true }).fill("16000");
  await press(page, t.details.save);
  await expect(page.getByText(t.details.saved)).toBeVisible();

  // Who answers booking requests stays the same after a reload.
  const isAutomatic = page.getByRole("switch", { name: t.bookings.auto });
  await expect(isAutomatic).not.toBeChecked();
  await isAutomatic.click();
  await expect(isAutomatic).toBeEnabled();
  await page.reload();
  await expect(isAutomatic).toBeChecked();

  // Each branch has its own rooms and hours.
  const rooms = page.getByRole("region", { name: t.rooms.title });
  await press(page, t.rooms.add);
  await page.getByLabel(t.rooms.name, { exact: true }).fill("Room 1");
  await press(page, t.save);
  await expect(rooms.getByText("Room 1", { exact: true })).toBeVisible();
  await page
    .getByRole("region", { name: t.hours.title })
    .getByRole("switch")
    .first()
    .click();
  await page.getByLabel(t.hours.to, { exact: true }).fill("08:00");
  await press(page, t.hours.save);
  await expect(page.getByText(t.hours.error)).toBeVisible();
  await page.getByLabel(t.hours.to, { exact: true }).fill("17:00");
  await press(page, t.hours.save);
  await expect(page.getByText(t.hours.saved)).toBeVisible();

  const choice = page.getByRole("combobox", { name: switcher.label });
  await expect(choice).toHaveText("First branch");
  await choice.click();
  await page.getByRole("option", { name: "Second branch" }).click();
  await expect(rooms.getByText(t.rooms.empty)).toBeVisible();
  await expect(page.getByLabel(t.hours.to, { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(choice).toHaveText("Second branch");
  await choice.click();
  await page.getByRole("option", { name: "First branch" }).click();
  await expect(rooms.getByText("Room 1", { exact: true })).toBeVisible();
  await expect(page.getByLabel(t.hours.to, { exact: true })).toHaveValue(
    "17:00",
  );

  await press(page, t.services.add);
  await page.getByLabel(t.services.nameAr, { exact: true }).fill("رسم قلب");
  await page.getByLabel(t.services.nameEn, { exact: true }).fill("ECG");
  await press(page, t.save);
  await expect(page.getByText(t.services.priceError)).toBeVisible();
  await page.getByLabel(t.services.price, { exact: true }).fill("٢٥٠");
  await press(page, t.save);
  await expect(
    page.getByRole("region", { name: t.services.title }).getByText(/^250/),
  ).toBeVisible();

  await press(page, t.branches.add);
  await page.getByLabel(t.branches.name, { exact: true }).fill("Third branch");
  await field(page, "areaId").click();
  await page.getByRole("option").first().click();
  await field(page, "addressLine").fill("3 Test Street");
  await press(page, t.save);
  await expect(page.getByText(t.branches.saved)).toBeVisible();
  await choice.click();
  await expect(page.getByRole("option")).toHaveCount(3);
  expect(await db.clinicBranch.count({ where: { clinicId } })).toBe(3);

  // It fits on a phone.
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  // The license, the longest text of its card, stays inside the card in every font.
  const card = (await details.boundingBox())!;
  const license = (await details.getByText(/E2E-/).boundingBox())!;
  expect(license.x).toBeGreaterThan(card.x);
  expect(license.x + license.width).toBeLessThan(card.x + card.width);
});

test("staff can't change the settings", async ({ page }) => {
  const { id: clinicId } = await makeOwner(page);
  await db.clinicMember.updateMany({
    where: { clinicId },
    data: { memberRole: "STAFF" },
  });
  await page.goto("/clinic/settings");
  await expect(
    page.getByText(messages().clinicSettings.ownerOnly),
  ).toBeVisible();
});
