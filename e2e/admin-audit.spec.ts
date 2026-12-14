import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, press, setUpAccounts, signIn } from "./accounts";
import { db } from "./database";

setUpAccounts();

test("an opened emergency card is an incident until an admin reviews it", async ({
  page,
}) => {
  test.slow();
  const messages = test.info().project.name === "ar" ? ar : en;
  const t = messages.adminAudit;
  const account = await createPatient(page);
  await signIn(page, account.email);
  await page.waitForURL("/patient");
  await db.user.update({
    where: { email: account.email },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });
  const { id: patientId, mrn } = account.user.patient!;
  const name = `Dr. ${mrn}`;
  const startedAt = new Date();
  const incident = await db.breakGlassAccess.create({
    data: {
      patientId,
      accessorName: name,
      accessorLicense: "E2E",
      method: "QR",
      reason: "Unconscious in the ER",
      startedAt,
      expiresAt: new Date(startedAt.getTime() + 3_600_000),
    },
  });

  await page.goto("/admin/ai-safety");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Unconscious in the ER")).toBeVisible();
  await press(page, t.incidents.justified);
  await expect(sheet.getByText(t.incidents.noteError)).toBeVisible();
  await sheet
    .getByLabel(t.incidents.fields.note)
    .fill("The hospital confirmed it");
  await press(page, t.incidents.justified);
  await expect(page.getByText(t.incidents.done)).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(
    await db.breakGlassAccess.findUniqueOrThrow({ where: { id: incident.id } }),
  ).toMatchObject({ reviewStatus: "JUSTIFIED" });

  // The review is in the log, which is searched without the number being in the address (PRIV-05).
  await page.getByRole("banner").getByRole("searchbox").fill(mrn);
  await expect(
    page.getByRole("cell", { name: t.log.action.BREAK_GLASS_REVIEWED }),
  ).toHaveCount(1);
  expect(page.url()).not.toContain(mrn);

  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
