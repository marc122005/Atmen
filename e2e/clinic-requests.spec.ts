import { randomInt } from "node:crypto";

import { type Browser, expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { datesBetween, toCairo } from "../src/lib/time";
import type { ClinicMemberRole } from "../generated/prisma/enums";
import {
  createPatient,
  makeDoctor,
  makeOwner,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

/** Someone else, in their own browser. */
async function openBrowser(browser: Browser) {
  const context = await browser.newContext({
    extraHTTPHeaders: {
      "X-Forwarded-For": `203.0.${randomInt(256)}.${randomInt(256)}`,
    },
  });
  return context.newPage();
}

/** A clinic, a doctor with hours in it, and a patient who asks them for a visit. */
async function askForVisit(
  page: Page,
  browser: Browser,
  memberRole: ClinicMemberRole,
) {
  const t = messages().booking;
  const clinic = await makeOwner(page);
  const branch = await db.clinicBranch.findFirstOrThrow({
    where: { clinicId: clinic.id, isMain: true },
  });
  const doctorPage = await openBrowser(browser);
  const { doctorId, userId } = await makeDoctor(doctorPage);
  await db.clinicMember.create({
    data: { clinicId: clinic.id, userId, memberRole, status: "ACTIVE" },
  });
  await db.availabilityRule.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      doctorId,
      clinicId: clinic.id,
      branchId: branch.id,
      weekday,
      startTime: new Date("1970-01-01T17:00:00Z"),
      endTime: new Date("1970-01-01T21:00:00Z"),
      slotMinutes: 60,
      visitType: "IN_CLINIC" as const,
      validFrom: new Date("2026-01-01"),
    })),
  });

  const patientPage = await openBrowser(browser);
  const { email } = await createPatient(patientPage);
  await signIn(patientPage, email);
  await patientPage.waitForURL("/patient");
  await patientPage.goto(`/patient/book?doctor=${doctorId}`);
  // Not today: the last time of today may be about to pass.
  await patientPage
    .getByRole("group", { name: t.days, exact: true })
    .locator("button[aria-pressed]:enabled")
    .nth(1)
    .click();
  await patientPage
    .getByRole("group", { name: t.times, exact: true })
    .getByRole("button")
    .last()
    .click();
  await press(patientPage, t.confirm);
  await expect(patientPage.getByText(t.done.requestedBody)).toBeVisible();
  const visit = await db.appointment.findFirstOrThrow({ where: { doctorId } });
  expect(visit).toMatchObject({ status: "REQUESTED", clinicId: clinic.id });
  return {
    doctorPage,
    patientPage,
    /** How many days from today. */
    daysAhead:
      datesBetween(toCairo(new Date()).date, toCairo(visit.startsAt).date)
        .length - 1,
    close: async () => {
      await doctorPage.context().close();
      await patientPage.context().close();
    },
  };
}

async function expectConfirmed(patientPage: Page) {
  const t = messages().visits;
  await patientPage.goto("/patient/visits");
  await expect(
    patientPage
      .getByRole("region", { name: t.upcoming })
      .getByText(t.status.CONFIRMED, { exact: true }),
  ).toBeVisible();
}

test("a clinic accepts a request for a doctor who only works there", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const t = messages();
  const { doctorPage, patientPage, daysAhead, close } = await askForVisit(
    page,
    browser,
    "DOCTOR",
  );
  // It isn't the doctor's to answer.
  await doctorPage.goto("/doctor/requests");
  await expect(doctorPage.getByText(t.requests.empty)).toBeVisible();

  // The overview says that something waits, whatever the day is.
  await page.goto("/clinic");
  await page
    .getByRole("region", { name: t.clinicRequests.title })
    .getByRole("link", { name: t.clinicRequests.open })
    .click();
  await page.waitForURL("/clinic/requests");
  const row = page.getByRole("listitem", { name: "Test Person" });
  await expect(row).toBeVisible();
  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.goto("/clinic/calendar");
  for (let day = 0; day < daysAhead; day++)
    await press(page, t.clinicCalendar.after);
  const card = page.getByRole("button", { name: /Test Person/ });
  await card.click();
  const sheet = page.getByRole("dialog");
  for (const answer of [t.requests.decline.open, t.requests.propose.open])
    await expect(
      sheet.getByRole("button", { name: answer, exact: true }),
    ).toBeVisible();
  await press(page, t.requests.accept);
  await expect(
    page.getByText(t.requests.done.accepted.replace("{name}", "Test Person")),
  ).toBeVisible();
  await expect(card.getByText(t.clinicCalendar.status.CONFIRMED)).toBeVisible();

  await expectConfirmed(patientPage);
  await doctorPage.goto("/doctor/schedule");
  await press(doctorPage, t.schedule.views.day);
  for (let day = 0; day < daysAhead; day++)
    await press(doctorPage, t.schedule.after);
  await expect(
    doctorPage.locator("#content").getByRole("button", { name: /Test Person/ }),
  ).toBeVisible();
  await close();
});

test("a clinic declines and suggests from its list of requests", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const t = messages();
  const { patientPage, close } = await askForVisit(page, browser, "DOCTOR");
  await page.goto("/clinic/requests");
  await press(page, t.requests.propose.open);
  await page
    .getByRole("dialog")
    .getByRole("group", { name: t.booking.times, exact: true })
    .getByRole("button")
    .last()
    .click();
  await press(page, t.requests.propose.confirm);
  await expect(
    page.getByText(t.requests.done.proposed.replace("{name}", "Test Person")),
  ).toBeVisible();

  await press(page, t.requests.decline.open);
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("textbox").fill("The doctor is away that week");
  await dialog
    .getByRole("button", { name: t.requests.decline.confirm, exact: true })
    .click();
  await expect(page.getByText(t.clinicRequests.empty)).toBeVisible();
  await patientPage.goto("/patient/visits");
  await expect(
    patientPage.getByText("The doctor is away that week"),
  ).toBeVisible();
  await close();
});

test("a doctor answers for the clinic they own", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const t = messages();
  const { doctorPage, patientPage, close } = await askForVisit(
    page,
    browser,
    "OWNER",
  );
  await page.goto("/clinic/requests");
  await expect(page.getByText(t.clinicRequests.empty)).toBeVisible();
  await doctorPage.goto("/doctor/requests");
  await press(doctorPage, t.requests.accept);
  await expect(doctorPage.getByText(t.requests.empty)).toBeVisible();
  await expectConfirmed(patientPage);
  await close();
});
