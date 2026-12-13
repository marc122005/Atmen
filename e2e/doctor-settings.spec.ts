import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  chooseFile,
  digits,
  field,
  makeDoctor,
  press,
  setUpAccounts,
  uploadTexts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const isArabic = () => test.info().project.name === "ar";
const texts = () => (isArabic() ? ar : en).doctorProfile;

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const addDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("a doctor sets up their profile, clinic, fees and week", async ({
  page,
}) => {
  test.slow();
  const t = texts();
  const { doctorId } = await makeDoctor(page);
  await page.goto("/doctor/settings");

  // Nothing to work from yet.
  await expect(page.getByText(t.hours.needsPlace)).toBeVisible();
  await expect(
    page.getByRole("button", { name: t.hours.add, exact: true }),
  ).toBeDisabled();

  await page
    .getByLabel(t.about.professionalTitle, { exact: true })
    .fill("Consultant");
  await page.getByLabel(t.about.yearsLabel, { exact: true }).fill("٨٠");
  await press(page, t.about.save);
  await expect(page.getByText(t.about.yearsError)).toBeVisible();
  await page.getByLabel(t.about.yearsLabel, { exact: true }).fill("١٨");
  await page.getByLabel(t.about.bioEn, { exact: true }).fill("Heart care");
  await press(page, t.about.save);
  await expect(page.getByText(t.about.saved)).toBeVisible();

  // Their own clinic, which an admin has to check.
  await press(page, t.work.add);
  await field(page, "clinicNameAr").fill("عيادتي");
  await field(page, "clinicNameEn").fill("My clinic");
  await field(page, "areaId").click();
  await page.getByRole("option").first().click();
  await field(page, "addressLine").fill("1 Test Street");
  await field(page, "licenseNumber").fill(`E2E-${digits(10)}`);
  await chooseFile(page, "%PDF-1.4\n%%EOF\n");
  await expect(page.getByText(uploadTexts().done)).toBeVisible();
  await press(page, t.work.submit);
  await expect(page.getByText(t.work.added)).toBeVisible();
  await expect(page.getByText(t.work.pending, { exact: true })).toBeVisible();

  await page.getByLabel(t.fees.inClinic, { exact: true }).fill("550.50");
  await page.getByRole("switch", { name: t.fees.accepts }).click();
  await press(page, t.fees.save);
  await expect(page.getByText(t.fees.videoError)).toBeVisible();
  await page.getByLabel(t.fees.video, { exact: true }).fill("450");
  await press(page, t.fees.save);
  await expect(page.getByText(t.fees.saved)).toBeVisible();

  // "Every Monday 5 to 9" (the first row starts with 5 to 9).
  await press(page, t.hours.add);
  await choose(page, t.hours.day, isArabic() ? "الاثنين" : "Monday");
  await page.getByLabel(t.hours.to, { exact: true }).fill("16:00");
  await press(page, t.hours.save);
  await expect(page.getByText(t.hours.orderError)).toBeVisible();
  await page.getByLabel(t.hours.to, { exact: true }).fill("21:00");
  await press(page, t.hours.save);
  await expect(page.getByText(t.hours.saved)).toBeVisible();
  const rules = await db.$queryRaw`
    SELECT weekday, start_time::text AS start, end_time::text AS end, timezone
    FROM availability_rules WHERE doctor_id = ${doctorId}::uuid`;
  expect(rules).toEqual([
    {
      weekday: 1,
      start: "17:00:00",
      end: "21:00:00",
      timezone: "Africa/Cairo",
    },
  ]);

  await press(page, t.exceptions.addOff);
  await page
    .getByLabel(t.exceptions.firstDay, { exact: true })
    .fill(addDays(10));
  await page.getByLabel(t.exceptions.lastDay, { exact: true }).fill(addDays(9));
  await press(page, t.exceptions.save);
  await expect(page.getByText(t.exceptions.lastError)).toBeVisible();
  await page
    .getByLabel(t.exceptions.lastDay, { exact: true })
    .fill(addDays(12));
  await page.getByLabel(t.exceptions.reason, { exact: true }).fill("Holiday");
  await press(page, t.exceptions.save);
  await expect(
    page.getByText(t.exceptions.saved, { exact: true }),
  ).toBeVisible();

  await press(page, t.exceptions.addExtra);
  await page
    .getByRole("dialog")
    .getByLabel(t.exceptions.date, { exact: true })
    .fill(addDays(20));
  await choose(page, t.hours.where, t.hours.video);
  await press(page, t.exceptions.save);
  await expect(
    page.getByText(t.exceptions.extra, { exact: true }),
  ).toBeVisible();

  // All of it is still there after a reload, and days off can be removed.
  await page.reload();
  await expect(
    page.getByLabel(t.about.yearsLabel, { exact: true }),
  ).toHaveValue("18");
  await expect(page.getByLabel(t.fees.inClinic, { exact: true })).toHaveValue(
    "550.5",
  );
  await expect(page.getByLabel(t.hours.from, { exact: true })).toHaveValue(
    "17:00",
  );
  // A line of hours stays inside its card.
  const line = page.getByRole("group").filter({ has: page.locator("input") });
  const isInside = (row: Element) => {
    const card = row.closest("form")!.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    return box.left >= card.left && box.right <= card.right;
  };
  expect(await line.evaluate(isInside)).toBe(true);
  await page
    .getByRole("listitem")
    .filter({ hasText: "Holiday" })
    .getByRole("button")
    .click();
  await expect(page.getByText(t.exceptions.removed)).toBeVisible();
  await expect(page.getByText("Holiday")).toHaveCount(0);

  // Patients see it too.
  await page.getByRole("link", { name: t.preview, exact: true }).click();
  await page.waitForURL(`/doctors/${doctorId}`);
  await expect(page.getByText("Heart care")).toBeVisible();
});
