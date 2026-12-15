import { createHash, randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createCode,
  digits,
  field,
  fillSignIn,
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
  await fillSignIn(page, "DOCTOR", email);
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

test("a doctor answers invitations from their home page, and the clinic sees it", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = messages().clinicInvitation;
  const tTeam = messages().clinicTeam;
  const isArabic = test.info().project.name === "ar";
  const clinicName = isArabic ? "عيادة القلب" : "Heart Clinic";
  const { email, userId } = await makeDoctor(page);

  // The owner, in another browser.
  const { locale, baseURL } = test.info().project.use;
  const context = await browser.newContext({
    locale,
    baseURL,
    storageState: await page.context().storageState(),
  });
  await context.clearCookies({ name: /session/ });
  const ownerPage = await context.newPage();
  const clinic = await makeOwner(ownerPage);

  const region = page.getByRole("region", {
    name: t.region.replace("{name}", clinicName),
  });
  const list = ownerPage.getByRole("region", {
    name: tTeam.invitations.title,
  });
  for (const accept of [false, true]) {
    await createInvitation(clinic, email, "DOCTOR");
    await page.goto("/doctor");
    await expect(region).toBeVisible();
    await region
      .getByRole("button", { name: accept ? t.accept : t.decline })
      .click();
    await expect(
      page.getByText(
        (accept ? t.accepted : t.declinedOne).replace("{name}", clinicName),
      ),
    ).toBeVisible();
    await expect(region).toHaveCount(0);
    expect(
      await db.clinicMember.count({ where: { clinicId: clinic.id, userId } }),
    ).toBe(accept ? 1 : 0);
    await ownerPage.goto("/clinic/doctors");
    const { status } = tTeam.invitations;
    await expect(
      list.getByText(accept ? status.ACCEPTED : status.REJECTED),
    ).toBeVisible();
  }
  await expect(
    ownerPage.getByRole("group", {
      name: messages().records.doctor.replace("{name}", "Test Person"),
    }),
  ).toBeVisible();

  // It fits on a phone.
  await ownerPage.setViewportSize({ width: 375, height: 812 });
  expect(
    await ownerPage.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await context.close();
});

test("a doctor declines with the link from the email", async ({ page }) => {
  test.slow();
  const t = messages().clinicInvitation;
  const { email, userId } = await makeDoctor(page);
  const clinic = await createClinic();
  const link = await createInvitation(clinic, email, "DOCTOR");
  await page.goto(link);
  await press(page, t.decline);
  await expect(page.getByText(t.declined.title)).toBeVisible();
  expect(
    await db.clinicMember.count({ where: { clinicId: clinic.id, userId } }),
  ).toBe(0);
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
  await fillSignIn(page, "CLINIC", email);
  await page.waitForURL("/clinic");
});
