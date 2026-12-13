import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  digits,
  field,
  PASSWORD,
  press,
  setUpAccounts,
  signIn,
  texts,
  trackEmail,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const isArabic = () => test.info().project.name === "ar";
const messages = () => (isArabic() ? ar : en);

/** A doctor who sees people by video every evening. */
async function createDoctor() {
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  return db.doctor.create({
    data: {
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: "APPROVED",
      feeTelehealthPiasters: 40_000,
      user: {
        create: {
          name: `Zz${digits(8)}`,
          email,
          emailVerified: true,
          role: "DOCTOR",
          status: "APPROVED",
        },
      },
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
    include: { user: true },
  });
}

/** The last time of the second day with free times, so it is never in the past. */
async function chooseTime(page: Page) {
  const t = messages().booking;
  const days = page.getByRole("group", { name: t.days, exact: true });
  await days.locator("button[aria-pressed]:enabled").nth(1).click();
  const time = page
    .getByRole("group", { name: t.times, exact: true })
    .getByRole("button")
    .last();
  await time.click();
  await expect(time).toHaveAttribute("aria-pressed", "true");
}

test("a patient finds a doctor and books a time", async ({ page }) => {
  const t = messages().booking;
  const doctor = await createDoctor();
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await page.goto("/patient/book");
  const filters = messages().directory.filters;
  await page
    .getByLabel(filters.name, { exact: true })
    .fill(doctor.user.name ?? "");
  await press(page, filters.search);
  await page
    .getByRole("group", { name: t.nextTimes })
    .getByRole("button")
    .first()
    .click();
  await chooseTime(page);
  await page.getByLabel(t.reason).fill("Toothache");

  // Two clicks before the first answer is back.
  await page.getByRole("button", { name: t.confirm }).dblclick();
  await expect(page.getByText(t.done.requestedBody)).toBeVisible();
  const visits = await db.appointment.findMany({
    where: { doctorId: doctor.id },
  });
  expect(visits).toMatchObject([
    { status: "REQUESTED", reason: "Toothache", feePiasters: 40_000 },
  ]);

  const download = page.waitForEvent("download");
  await press(page, t.done.calendar);
  expect((await download).suggestedFilename()).toMatch(/^atmen-visit-.*\.ics$/);
});

test("two tabs can't have the same time", async ({ page, context }) => {
  const t = messages().booking;
  const doctor = await createDoctor();
  const { email } = await createPatient(page);
  // From the public page, signing in leads to booking that doctor.
  await page.goto(`/doctors/${doctor.id}`);
  await page.getByRole("link", { name: t.bookThis }).click();
  await field(page, "email").fill(email);
  await field(page, "password").fill(PASSWORD);
  await press(page, texts().signIn.submit.PATIENT);
  await page.waitForURL(`/patient/book?doctor=${doctor.id}`);
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto(`/patient/book?doctor=${doctor.id}`);
    await chooseTime(tab);
  }
  await Promise.all(
    [page, other].map((tab) =>
      tab.getByRole("button", { name: t.confirm }).click(),
    ),
  );
  const isBooked = (tab: Page) => tab.getByText(t.done.requestedBody);
  const isTaken = (tab: Page) => tab.getByText(t.taken);
  for (const tab of [page, other])
    await expect(isBooked(tab).or(isTaken(tab))).toBeVisible();
  const [winner, loser] = (await isBooked(page).isVisible())
    ? [page, other]
    : [other, page];
  await expect(isBooked(winner)).toBeVisible();
  await expect(isTaken(loser)).toBeVisible();
  expect(await db.appointment.count({ where: { doctorId: doctor.id } })).toBe(
    1,
  );

  // The time that is gone isn't offered any more, and another one works.
  const times = loser.getByRole("group", { name: t.times, exact: true });
  await expect(times.getByRole("button")).toHaveCount(3);
  await times.getByRole("button").last().click();
  await loser.getByRole("button", { name: t.confirm }).click();
  await expect(isBooked(loser)).toBeVisible();
});
