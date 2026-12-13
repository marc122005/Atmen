import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, makeDoctor, press, setUpAccounts } from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const HOUR = 60 * 60 * 1000;

async function addVisit(
  doctorId: string,
  patient: { id: string; patient: { id: string } | null },
  startsAt: Date,
) {
  return db.appointment.create({
    data: {
      doctorId,
      patientId: patient.patient!.id,
      bookedById: patient.id,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status: "CONFIRMED",
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR / 2),
      reason: "Cholesterol follow-up",
    },
  });
}

const openVisit = (page: Page) =>
  page.locator("#content").getByRole("button", { name: /Test Person/ });

test("a doctor takes today's visit from arriving to done", async ({ page }) => {
  const t = messages();
  const { user } = await createPatient(page);
  const { doctorId } = await makeDoctor(page);
  const { id } = await addVisit(
    doctorId,
    user,
    new Date(Date.now() - 60 * 1000),
  );
  await page.goto("/doctor");
  await expect(page.getByText("Cholesterol follow-up")).toBeVisible();
  await openVisit(page).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(t.schedule.notShared)).toBeVisible();
  await sheet
    .getByRole("button", { name: t.schedule.steps.CHECKED_IN })
    .click();
  await sheet
    .getByRole("button", { name: t.schedule.steps.IN_PROGRESS })
    .click();
  await expect(sheet.getByText(t.schedule.status.IN_PROGRESS)).toBeVisible();
  await page.keyboard.press("Escape");
  const now = page.getByRole("region", { name: t.today.now });
  await now.getByRole("button", { name: t.today.openVisit }).click();
  await sheet.getByRole("button", { name: t.schedule.steps.COMPLETED }).click();
  await expect(sheet.getByText(t.schedule.status.COMPLETED)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(now).toBeHidden();
  const visit = await db.appointment.findUniqueOrThrow({ where: { id } });
  expect(visit.status).toBe("COMPLETED");
});

test("the schedule shows visits on their day in Cairo", async ({ page }) => {
  const t = messages();
  const isArabic = messages() === ar;
  const { user } = await createPatient(page);
  const { doctorId } = await makeDoctor(page);
  // 00:30 on Friday 1 January 2027 in Cairo, which is still Thursday in UTC.
  const startsAt = new Date("2026-12-31T22:30:00Z");
  await addVisit(doctorId, user, startsAt);
  // The clock of the browser, so the test works on any day.
  await page.clock.setFixedTime(new Date("2026-12-29T10:00:00Z"));
  await page.goto("/doctor/schedule");
  const day = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /Test Person/ }) });
  await expect(day.getByRole("heading")).toContainText("1");
  await expect(day.getByRole("heading")).not.toContainText("31");
  await expect(day.getByText(isArabic ? "12:30 ص" : "12:30 AM")).toBeVisible();

  await press(page, t.schedule.views.month);
  const isFirstOfJanuary = isArabic ? /الجمعة، 1 يناير/ : /Friday, 1 January/;
  await page.getByRole("button", { name: isFirstOfJanuary }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: isFirstOfJanuary }),
  ).toBeVisible();
  await openVisit(page).click();
  // Too early to say that someone came.
  await expect(page.getByRole("dialog")).toContainText(t.schedule.early);
});
