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

test("a clinic books, moves and cancels a visit from its calendar", async ({
  page,
}) => {
  test.slow();
  const t = messages().clinicCalendar;
  const tTimes = messages().booking;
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
      clinicMemberships: {
        create: { clinicId: clinic.id, memberRole: "DOCTOR", status: "ACTIVE" },
      },
    },
    include: { doctor: true },
  });
  await db.availabilityRule.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      doctorId: doctor!.id,
      clinicId: clinic.id,
      branchId: branch.id,
      weekday,
      startTime: new Date("1970-01-01T09:00:00Z"),
      endTime: new Date("1970-01-01T12:00:00Z"),
      slotMinutes: 30,
      visitType: "IN_CLINIC" as const,
      validFrom: new Date("2026-01-01"),
    })),
  });
  await db.clinicPatient.create({
    data: {
      clinicId: clinic.id,
      createdById: clinic.ownerUserId,
      fullName: "Salma Hassan",
    },
  });
  const getVisits = () =>
    db.appointment.findMany({
      where: { clinicId: clinic.id },
      select: { status: true, startsAt: true, source: true },
    });

  await page.goto("/clinic/calendar");
  await press(page, t.after);
  await press(page, t.new);
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(t.book.person).fill("salma");
  await sheet.getByRole("button", { name: /Salma Hassan/ }).click();
  const times = sheet.getByRole("group", { name: tTimes.times, exact: true });
  await times.getByRole("button").nth(1).click();
  await press(page, t.book.confirm);

  const card = page.getByRole("button", { name: /Salma Hassan/ });
  await expect(card.getByText(t.status.CONFIRMED)).toBeVisible();
  const [booked] = await getVisits();
  expect(booked).toMatchObject({ status: "CONFIRMED", source: "CLINIC_DESK" });

  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });

  await card.click();
  await press(page, t.move.open);
  // Tomorrow, whatever the time is now. The first two buttons are for other weeks.
  await sheet
    .getByRole("group", { name: tTimes.days, exact: true })
    .getByRole("button")
    .nth(3)
    .click();
  await times.getByRole("button").last().click();
  await press(page, t.move.confirm);
  await expect(page.getByText(t.move.done)).toBeVisible();
  const [moved] = await getVisits();
  expect(moved!.startsAt).not.toEqual(booked!.startsAt);

  await card.click();
  await press(page, t.cancel.open);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.cancel.open })
    .click();
  await expect(page.getByText(t.cancel.done)).toBeVisible();
  await expect(card).toHaveCount(0);
});
