import { randomInt } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { toCairo } from "../src/lib/time";
import {
  createPatient,
  digits,
  makeDoctor,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

/** Checkpoint 4 of the plan: everything between a search and an access that is turned off. */
test("from finding a doctor to taking the records back", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = test.info().project.name === "ar" ? ar : en;
  const doctorName = `Zz${digits(8)}`;
  const { doctorId } = await makeDoctor(page);
  await db.doctor.update({
    where: { id: doctorId },
    data: {
      feeTelehealthPiasters: 40_000,
      user: { update: { name: doctorName } },
      availabilityRules: {
        create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          visitType: "TELEHEALTH" as const,
          startTime: new Date("1970-01-01T17:00:00Z"),
          endTime: new Date("1970-01-01T21:00:00Z"),
          slotMinutes: 60,
          validFrom: new Date("2026-01-01"),
        })),
      },
    },
  });
  const context = await browser.newContext({
    extraHTTPHeaders: {
      "X-Forwarded-For": `203.0.${randomInt(256)}.${randomInt(256)}`,
    },
  });
  const patientPage = await context.newPage();
  const { email, user } = await createPatient(patientPage);
  const patientId = user.patient!.id;
  await signIn(patientPage, email);
  await patientPage.waitForURL("/patient");

  // The patient searches and books.
  await patientPage.goto("/patient/book");
  await patientPage
    .getByLabel(t.directory.filters.name, { exact: true })
    .fill(doctorName);
  await press(patientPage, t.directory.filters.search);
  await patientPage
    .getByRole("group", { name: t.booking.nextTimes })
    .getByRole("button")
    .first()
    .click();
  // Not today: the last time of today may be about to pass.
  await patientPage
    .getByRole("group", { name: t.booking.days, exact: true })
    .locator("button[aria-pressed]:enabled")
    .nth(1)
    .click();
  await patientPage
    .getByRole("group", { name: t.booking.times, exact: true })
    .getByRole("button")
    .last()
    .click();
  await press(patientPage, t.booking.confirm);
  await expect(
    patientPage.getByText(t.booking.done.requestedBody),
  ).toBeVisible();

  // Nothing is in the patient's calendar before the doctor accepts. Opening records is another matter.
  const calendar = t.patientCalendar;
  const event = patientPage.getByRole("listitem", {
    name: t.records.doctor.replace("{name}", doctorName),
  });
  const { startsAt } = await db.appointment.findFirstOrThrow({
    where: { patientId },
  });
  const openCalendar = async () => {
    await patientPage.goto("/patient/calendar");
    // The visit can be in the next month.
    if (
      toCairo(startsAt).date.slice(0, 7) !==
      toCairo(new Date()).date.slice(0, 7)
    )
      await press(patientPage, calendar.after);
  };
  await openCalendar();
  await expect(patientPage.getByText(calendar.emptyMonth)).toBeVisible();
  await page.goto("/doctor/requests");
  await press(page, t.requests.accept);
  await expect(page.getByText(t.requests.empty)).toBeVisible();
  await openCalendar();
  await expect(event).toHaveCount(1);
  await expect(
    event.getByText(calendar.status.CONFIRMED, { exact: true }),
  ).toBeVisible();
  const download = patientPage.waitForEvent("download");
  await event.getByRole("button", { name: calendar.save }).click();
  expect((await download).suggestedFilename()).toMatch(/^atmen-visit-.*ics$/);
  // It fits on a phone.
  await patientPage.setViewportSize({ width: 375, height: 812 });
  expect(
    await patientPage.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await patientPage.setViewportSize({ width: 1280, height: 720 });

  const record = `/doctor/patient-record/${patientId}`;
  const notShared = page.getByText(t.patientFile.notShared.title);
  await page.goto(record);
  await expect(notShared).toBeVisible();

  // The doctor asks, and the patient allows it.
  await page.goto("/doctor/patients");
  await press(page, t.patients.request);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("combobox").click();
  await page.getByRole("option", { name: "Test Person" }).click();
  await sheet.getByText(t.access.scopes.PRESCRIPTIONS, { exact: true }).click();
  await sheet.getByRole("textbox").fill("To prepare your visit");
  await press(page, t.requestAccess.send);
  await expect(page.getByText(t.requestAccess.sent)).toBeVisible();
  await patientPage.goto("/patient/access");
  await patientPage
    .getByRole("button", {
      name: t.access.request.allow.replace("{duration}", t.access.durations[7]),
    })
    .click();
  const turnOff = patientPage.getByRole("button", {
    name: t.access.active.turnOff,
  });
  await expect(turnOff).toBeVisible();

  // The doctor opens the file and writes a prescription.
  await page.goto(record);
  const form = t.writeRecord.PRESCRIPTION;
  await press(page, form.open);
  for (const [label, text] of [
    [form.drugName, "Atorvastatin"],
    [form.dose, "1 tablet"],
    [form.frequency, "Every night"],
  ] as const)
    await sheet.getByRole("textbox", { name: label, exact: true }).fill(text);
  await press(page, t.writeRecord.save);
  await expect(page.getByText(t.writeRecord.saved)).toBeVisible();

  // The patient takes the access back, and keeps the prescription.
  await turnOff.click();
  await patientPage
    .getByRole("alertdialog")
    .getByRole("button", { name: t.access.revoke.confirm })
    .click();
  await expect(turnOff).toBeHidden();
  await page.goto(record);
  await expect(notShared).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Atorvastatin");
  await patientPage.goto("/patient/medical-history");
  await expect(patientPage.getByText("Atorvastatin").first()).toBeVisible();

  // Cancelling the visit shows in the calendar too.
  await patientPage.goto("/patient/visits");
  await press(patientPage, t.visits.cancel.open);
  await patientPage
    .getByRole("alertdialog")
    .getByRole("button", { name: t.visits.cancel.confirm })
    .click();
  await expect(patientPage.getByText(t.visits.cancel.done)).toBeVisible();
  await openCalendar();
  await expect(
    event.getByText(calendar.status.CANCELLED, { exact: true }),
  ).toBeVisible();
  await context.close();
});
