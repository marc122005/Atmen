import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { endOfHours, minutesAfter, toCairo } from "../src/lib/time";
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

test("a check-in on one screen shows up on another", async ({ page }) => {
  test.slow();
  const t = messages().clinicOverview;
  const tStatus = messages().clinicCalendar.status;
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
        create: {
          clinicId: clinic.id,
          memberRole: "DOCTOR",
          status: "ACTIVE",
          defaultBranchId: branch.id,
        },
      },
    },
    include: { doctor: true },
  });
  const { id: clinicPatientId } = await db.clinicPatient.create({
    data: {
      clinicId: clinic.id,
      createdById: clinic.ownerUserId,
      fullName: "Salma Hassan",
    },
  });
  // The last minutes of today, whatever the time is now.
  const endsAt = endOfHours(toCairo(new Date()).date, "24:00");
  await db.appointment.create({
    data: {
      doctorId: doctor!.id,
      clinicPatientId,
      clinicId: clinic.id,
      branchId: branch.id,
      bookedById: clinic.ownerUserId,
      visitType: "IN_CLINIC",
      status: "CONFIRMED",
      source: "CLINIC_DESK",
      startsAt: minutesAfter(endsAt, -5),
      endsAt,
    },
  });

  // The doctor's nurse has the same page open somewhere else.
  const other = await page.context().newPage();
  await other.goto("/clinic");
  await page.goto("/clinic");
  const room = { name: t.room.title, exact: true };
  const here = page.getByRole("region", room);
  const there = other.getByRole("region", room);
  await expect(there.getByText(t.room.empty)).toBeVisible();

  await press(page, t.room.checkInOne.replace("{name}", "Salma Hassan"));
  await expect(here.getByText(t.room.justArrived)).toBeVisible();
  // Nobody touches the other one.
  await expect(there.getByText(t.room.justArrived)).toBeVisible({
    timeout: 10_000,
  });

  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });

  for (const step of ["IN_PROGRESS", "COMPLETED"] as const) {
    await here.getByRole("button", { name: /Salma Hassan/ }).click();
    await press(page, messages().schedule.steps[step]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(here.getByText(tStatus[step], { exact: true })).toBeVisible();
  }
  await expect(there.getByText(tStatus.COMPLETED, { exact: true })).toBeVisible(
    { timeout: 10_000 },
  );
});
