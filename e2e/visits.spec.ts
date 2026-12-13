import { randomInt, randomUUID } from "node:crypto";

import { type Browser, expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  makeDoctor,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const DAY = 24 * 60 * 60 * 1000;

/** A doctor and a patient, each in their own browser, with a request between them. */
async function setUp(page: Page, browser: Browser) {
  const { doctorId } = await makeDoctor(page);
  await db.doctor.update({
    where: { id: doctorId },
    data: {
      feeTelehealthPiasters: 40_000,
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
    locale: test.info().project.use.locale,
    extraHTTPHeaders: {
      "X-Forwarded-For": `203.0.${randomInt(256)}.${randomInt(256)}`,
    },
  });
  const patientPage = await context.newPage();
  const { email, user } = await createPatient(patientPage);
  await signIn(patientPage, email);
  await patientPage.waitForURL("/patient");
  // In four days, at a time outside the doctor's hours, so all of those stay free.
  const startsAt = new Date(
    `${new Date(Date.now() + 4 * DAY).toISOString().slice(0, 10)}T08:00:00Z`,
  );
  const visit = await db.appointment.create({
    data: {
      doctorId,
      patientId: user.patient!.id,
      bookedById: user.id,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
      reason: "Headache for a week",
      idempotencyKey: randomUUID(),
    },
  });
  return { patientPage, visitId: visit.id, close: () => context.close() };
}

const getStatus = async (id: string) =>
  (await db.appointment.findUniqueOrThrow({ where: { id } })).status;

/** The last free time of a day in the sheet that is open. */
async function pickTime(page: Page) {
  const t = messages().booking;
  await page
    .getByRole("dialog")
    .getByRole("group", { name: t.times, exact: true })
    .getByRole("button")
    .last()
    .click();
}

test("a doctor accepts, and the patient sees it and then cancels", async ({
  page,
  browser,
}) => {
  const t = messages();
  const { patientPage, visitId, close } = await setUp(page, browser);
  const upcoming = patientPage.getByRole("region", { name: t.visits.upcoming });
  await patientPage.goto("/patient/visits");
  await expect(upcoming.getByText(t.visits.status.REQUESTED)).toBeVisible();

  await page.goto("/doctor/requests");
  await expect(page.getByText("Headache for a week")).toBeVisible();
  await press(page, t.requests.accept);
  await expect(
    page.getByText(t.requests.done.accepted.replace("{name}", "Test Person")),
  ).toBeVisible();
  await expect(page.getByText(t.requests.empty)).toBeVisible();

  // The bell says so, and leads to the visits.
  const bell = (count: string) =>
    patientPage.getByRole("button", {
      name: count ? t.bell.openUnread.replace("{count}", count) : t.bell.open,
      exact: true,
    });
  await patientPage.goto("/patient");
  await bell("1").click();
  await patientPage
    .getByRole("dialog")
    .getByRole("link", { name: t.notifications.visit.confirmed.title })
    .click();
  await patientPage.waitForURL("/patient/visits");
  await expect(bell("")).toBeVisible();

  // Home and the visits both say so.
  await patientPage.goto("/patient");
  await expect(
    patientPage
      .getByRole("region", { name: t.patientHome.visits })
      .getByText(t.visits.status.CONFIRMED),
  ).toBeVisible();
  await patientPage
    .getByRole("link", { name: t.patientHome.allVisits, exact: true })
    .click();
  await press(patientPage, t.visits.cancel.open);
  await patientPage
    .getByRole("alertdialog")
    .getByRole("button", { name: t.visits.cancel.confirm })
    .click();
  await expect(patientPage.getByText(t.visits.cancel.done)).toBeVisible();
  await expect(patientPage.getByText(t.visits.noUpcoming)).toBeVisible();
  expect(await getStatus(visitId)).toBe("CANCELLED");
  await close();
});

test("a doctor suggests another time and the patient takes it", async ({
  page,
  browser,
}) => {
  const t = messages();
  const { patientPage, visitId, close } = await setUp(page, browser);
  await page.goto("/doctor/requests");
  await press(page, t.requests.propose.open);
  await pickTime(page);
  await press(page, t.requests.propose.confirm);
  await expect(
    page.getByText(t.requests.done.proposed.replace("{name}", "Test Person")),
  ).toBeVisible();

  await patientPage.goto("/patient/visits");
  await expect(patientPage.getByText(t.visits.proposal.waiting)).toBeVisible();
  await press(patientPage, t.visits.proposal.accept);
  await expect(patientPage.getByText(t.visits.proposal.done)).toBeVisible();
  await expect(
    patientPage.getByText(t.visits.status.CONFIRMED, { exact: true }),
  ).toBeVisible();
  expect(await getStatus(visitId)).toBe("CONFIRMED");

  // Another time needs the doctor again.
  await press(patientPage, t.visits.reschedule.open);
  await pickTime(patientPage);
  await press(patientPage, t.visits.reschedule.confirm);
  await expect(patientPage.getByText(t.visits.reschedule.done)).toBeVisible();
  expect(await getStatus(visitId)).toBe("REQUESTED");
  await close();
});

test("a doctor moves one up, and declines with a reason", async ({
  page,
  browser,
}) => {
  const t = messages();
  const { patientPage, visitId, close } = await setUp(page, browser);
  const { startsAt } = await db.appointment.findUniqueOrThrow({
    where: { id: visitId },
  });
  await page.goto("/doctor/requests");
  await press(page, t.requests.moveUp.open);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.requests.moveUp.confirm })
    .click();
  await expect(page.getByText(t.requests.empty)).toBeVisible();
  const moved = await db.appointment.findUniqueOrThrow({
    where: { id: visitId },
  });
  expect(moved.status).toBe("CONFIRMED");
  expect(moved.startsAt.getTime()).toBeLessThan(startsAt.getTime());

  await db.appointment.update({
    where: { id: visitId },
    data: { status: "REQUESTED" },
  });
  await page.reload();
  await press(page, t.requests.decline.open);
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", {
    name: t.requests.decline.confirm,
  });
  await confirm.click();
  await expect(dialog.getByText(t.requests.decline.reasonError)).toBeVisible();
  await dialog
    .getByLabel(t.requests.decline.reason)
    .fill("I am away that week");
  await confirm.click();
  await expect(page.getByText(t.requests.empty)).toBeVisible();

  await patientPage.goto("/patient/visits");
  await expect(patientPage.getByText("I am away that week")).toBeVisible();
  await close();
});

test("a patient rates a visit once, and the doctor's page shows it", async ({
  page,
  browser,
}) => {
  const t = messages();
  const { patientPage, visitId, close } = await setUp(page, browser);
  const startsAt = new Date(Date.now() - 2 * DAY);
  const { doctorId } = await db.appointment.update({
    where: { id: visitId },
    data: {
      status: "COMPLETED",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    },
  });
  // Also remembered by the server, until the review changes it.
  await patientPage.goto(`/doctors/${doctorId}`);
  await expect(patientPage.getByText(t.directory.noReviews)).toBeVisible();

  const review = t.visits.review;
  const stars = (rating: number) =>
    review.stars.replace("{rating}", String(rating));
  await patientPage.goto("/patient/visits");
  await press(patientPage, review.open);
  const dialog = patientPage.getByRole("alertdialog");
  await press(patientPage, review.send);
  await expect(dialog.getByText(review.ratingError)).toBeVisible();
  // With the keyboard, because the radios are only drawn as stars.
  // The form moves the focus to the first star, and once more in a timer. A key before that would go there.
  await expect(dialog.getByRole("radio", { name: stars(1) })).toBeFocused();
  await patientPage.evaluate(() => new Promise((done) => setTimeout(done)));
  const three = dialog.getByRole("radio", { name: stars(3) });
  await three.press("Space");
  await expect(three).toBeChecked();
  await three.press("ArrowDown");
  await expect(dialog.getByRole("radio", { name: stars(4) })).toBeChecked();
  await dialog.getByRole("textbox").fill("Explained everything");
  await press(patientPage, review.send);
  await expect(patientPage.getByText(review.done)).toBeVisible();
  await expect(
    patientPage.getByText(review.given.replace("{rating}", "4")),
  ).toBeVisible();
  await expect(
    patientPage.getByRole("button", { name: review.open }),
  ).toBeHidden();

  await patientPage.goto(`/doctors/${doctorId}`);
  await expect(patientPage.getByText("4.0 (1)")).toBeVisible();
  await expect(patientPage.locator("body")).not.toContainText(
    "Explained everything",
  );
  await close();
});
