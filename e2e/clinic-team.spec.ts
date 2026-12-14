import { createHash, randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createCode,
  digits,
  field,
  makeDoctor,
  makeOwner,
  PASSWORD,
  press,
  setUpAccounts,
  texts,
  trackEmail,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

/** Stands in for the email, which is the only place that has the token. */
async function createInvitation(
  clinic: { id: string; ownerUserId: string },
  email: string,
  memberRole: "DOCTOR" | "STAFF",
) {
  const token = randomUUID();
  await db.clinicInvitation.create({
    data: {
      clinicId: clinic.id,
      email,
      memberRole,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      invitedById: clinic.ownerUserId,
    },
  });
  return `/invitation/${token}`;
}

/** A clinic whose owner doesn't sign in. */
async function createClinic() {
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  const { id } = await db.user.create({
    data: { name: "Owner", email, role: "CLINIC_OWNER", status: "APPROVED" },
  });
  return db.clinic.create({
    data: {
      ownerUserId: id,
      nameAr: "عيادة القلب",
      nameEn: "Heart Clinic",
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: "APPROVED",
    },
  });
}

test("an owner gives a doctor a room, and removes them", async ({ page }) => {
  test.slow();
  const t = messages().clinicTeam;
  const clinic = await makeOwner(page);
  const branch = await db.clinicBranch.findFirstOrThrow({
    where: { clinicId: clinic.id, isMain: true },
  });
  await db.room.create({
    data: { clinicId: clinic.id, branchId: branch.id, name: "Room 7" },
  });
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  const { id: userId } = await db.user.create({
    data: {
      name: "Huda Nabil",
      email,
      role: "DOCTOR",
      status: "APPROVED",
      doctor: {
        create: {
          licenseNumber: `E2E-${digits(10)}`,
          verificationStatus: "APPROVED",
        },
      },
    },
  });
  await db.clinicMember.create({
    data: {
      clinicId: clinic.id,
      userId,
      memberRole: "DOCTOR",
      status: "ACTIVE",
    },
  });
  await createInvitation(clinic, "waiting@example.test", "STAFF");

  await page.goto("/clinic/doctors");
  const name = messages().records.doctor.replace("{name}", "Huda Nabil");
  const card = page.getByRole("group", { name });
  await expect(card.getByText(t.verified)).toBeVisible();

  await press(page, t.invite.send);
  await expect(page.getByText(t.invite.emailError)).toBeVisible();
  await press(
    page,
    t.invitations.cancelOne.replace("{email}", "waiting@example.test"),
  );
  await expect(page.getByText("waiting@example.test")).toHaveCount(0);

  await press(page, t.manageOne.replace("{name}", name));
  await page.getByLabel(t.room, { exact: true }).click();
  await page.getByRole("option", { name: /Room 7/ }).click();
  await press(page, t.save);
  await expect(card.getByText("Room 7")).toBeVisible();

  // It fits on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);

  await press(page, t.manageOne.replace("{name}", name));
  await press(page, t.remove.action);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.remove.action })
    .click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("a doctor signs in and accepts an invitation", async ({ page }) => {
  test.slow();
  const t = messages().clinicInvitation;
  const { email, key, userId } = await makeDoctor(page);
  const clinic = await createClinic();
  const link = await createInvitation(clinic, email, "DOCTOR");
  // Leaves the portal first: without a session it goes to the sign-in page by itself.
  await page.goto("about:blank");
  await page.context().clearCookies({ name: /session/ });

  await page.goto(link);
  await page.getByRole("link", { name: t.signIn, exact: true }).click();
  await field(page, "email").fill(email);
  await field(page, "password").fill(PASSWORD);
  await press(page, texts().signIn.submit.PATIENT);
  await page.waitForURL("/two-step");
  await page
    .getByLabel(texts().fields.code.label)
    .first()
    .fill(createCode(key));
  await press(page, texts().twoStep.submit);
  await page.waitForURL(link);
  await press(page, t.accept);
  await page.waitForURL("/doctor");
  expect(
    await db.clinicMember.findFirst({ where: { clinicId: clinic.id, userId } }),
  ).toMatchObject({ memberRole: "DOCTOR", status: "ACTIVE" });

  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: t.notFound.title }),
  ).toBeVisible();
});

test("staff make their account from the invitation", async ({ page }) => {
  const t = messages().clinicInvitation;
  const clinic = await createClinic();
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  await page.goto(await createInvitation(clinic, email, "STAFF"));
  await press(page, t.createAccount);
  await expect(
    page.getByText(texts().fields.agreesToTerms.error),
  ).toBeVisible();
  await field(page, "name").fill("Front Desk");
  await field(page, "newPassword").fill(PASSWORD);
  await page.getByRole("checkbox").click();
  await press(page, t.createAccount);
  await page.waitForURL("/sign-in");
  await field(page, "email").fill(email);
  await field(page, "password").fill(PASSWORD);
  await press(page, texts().signIn.submit.PATIENT);
  // Two-step sign-in comes before anything in the clinic.
  await page.waitForURL("/two-step/setup");
});
