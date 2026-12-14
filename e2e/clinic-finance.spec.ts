import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  digits,
  makeOwner,
  press,
  setUpAccounts,
  trackEmail,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

test("a clinic bills a visit, prints the invoice and corrects it", async ({
  page,
}) => {
  test.slow();
  const t = messages().clinicFinance;
  const isArabic = test.info().project.name === "ar";
  const clinic = await makeOwner(page);
  const branch = await db.clinicBranch.findFirstOrThrow({
    where: { clinicId: clinic.id, isMain: true },
  });
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  const { doctor } = await db.user.create({
    data: {
      name: "Huda Nabil",
      email,
      emailVerified: true,
      role: "DOCTOR",
      status: "APPROVED",
      doctor: {
        create: {
          licenseNumber: `E2E-${digits(10)}`,
          verificationStatus: "APPROVED",
        },
      },
    },
    include: { doctor: true },
  });
  await db.clinicService.create({
    data: {
      clinicId: clinic.id,
      nameAr: "رسم قلب",
      nameEn: "ECG",
      pricePiasters: 15_000,
      durationMinutes: 10,
    },
  });
  const { id: clinicPatientId } = await db.clinicPatient.create({
    data: {
      clinicId: clinic.id,
      createdById: clinic.ownerUserId,
      fullName: "Salma Hassan",
    },
  });
  const startsAt = new Date(Date.now() - 3_600_000);
  await db.appointment.create({
    data: {
      doctorId: doctor!.id,
      clinicPatientId,
      clinicId: clinic.id,
      branchId: branch.id,
      bookedById: clinic.ownerUserId,
      visitType: "IN_CLINIC",
      status: "COMPLETED",
      source: "CLINIC_DESK",
      feePiasters: 40_000,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 15 * 60_000),
    },
  });

  await page.goto("/clinic/finance");
  await expect(page.getByText(t.empty.UNPAID)).toBeVisible();
  await press(page, t.new);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /Salma Hassan/ }).click();
  const service = isArabic ? "رسم قلب" : "ECG";
  await sheet.getByRole("checkbox", { name: service }).click();
  await sheet
    .getByRole("button", { name: t.create.moreOf.replace("{name}", service) })
    .click();
  await expect(sheet.getByText(/^700/)).toBeVisible();
  await press(page, t.create.confirm);

  // Opens the new one.
  await expect(sheet.getByText("INV-0001")).toBeVisible();
  const download = page.waitForEvent("download");
  await press(page, t.print[isArabic ? "ar" : "en"]);
  expect((await download).suggestedFilename()).toMatch(/^atmen-invoice-.*pdf$/);

  await press(page, t.pay.CASH);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.pay.CASH })
    .click();
  await expect(sheet.getByText(t.status.PAID, { exact: true })).toBeVisible();

  await press(page, t.credit.open);
  await press(page, t.credit.confirm);
  await expect(sheet.getByText(t.credit.amountError)).toBeVisible();
  await sheet.getByLabel(t.credit.amount).fill("150");
  await sheet.getByLabel(t.credit.reason).fill("One ECG too many");
  await press(page, t.credit.confirm);
  await expect(sheet.getByText("One ECG too many")).toBeVisible();

  await page.keyboard.press("Escape");
  await press(page, t.filter.PAID);
  await expect(
    page.getByRole("button", { name: /Salma Hassan.*INV-0001/ }),
  ).toBeVisible();

  // The owner also sees what that leaves.
  const { report } = t;
  const tile = (name: string) =>
    page.locator("dl > div, dl > *").filter({ hasText: name }).first();
  await expect(tile(report.income)).toContainText("550");
  await press(page, report.add);
  await press(page, report.save);
  await expect(sheet.getByText(t.credit.amountError)).toBeVisible();
  await sheet.getByRole("combobox", { name: report.kind }).click();
  await page.getByRole("option", { name: report.category.SALARY }).click();
  await sheet.getByRole("combobox", { name: report.member }).click();
  await page.getByRole("option", { name: "Test Person" }).click();
  await sheet.getByLabel(t.credit.amount).fill("200");
  await press(page, report.save);
  await expect(sheet).toBeHidden();
  await expect(tile(report.profit)).toContainText("350");
  await expect(
    page.getByText(`${report.category.SALARY} · Test Person`),
  ).toBeVisible();
  const file = page.waitForEvent("download");
  await press(page, report.download);
  expect((await file).suggestedFilename()).toMatch(/^atmen-finance-.*csv$/);
  await page
    .getByRole("button", { name: new RegExp(`^${report.remove} .*200`) })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: report.remove })
    .click();
  await expect(page.getByText(report.noExpenses)).toBeVisible();

  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
