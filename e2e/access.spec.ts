import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  digits,
  press,
  setUpAccounts,
  signIn,
  trackEmail,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const accessTexts = () => messages().access;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

/** A doctor who has asked for labs and scans. Doctors have no screen to ask from yet (phase 4). */
async function askAsDoctor(patientId: string, name: string) {
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  const { id: userId } = await db.user.create({
    data: {
      name,
      email,
      emailVerified: true,
      role: "DOCTOR",
      status: "APPROVED",
    },
  });
  const { id: granteeDoctorId } = await db.doctor.create({
    data: {
      userId,
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: "APPROVED",
    },
  });
  await db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId,
      requestedById: userId,
      scopes: ["LABS", "IMAGING"],
      purpose: "Checking your eyes",
      requestedDurationDays: 7,
    },
  });
  return fill(messages().records.doctor, { name });
}

async function openAccess(page: Page) {
  const { email, user } = await createPatient(page);
  const patientId = user.patient!.id;
  await signIn(page, email);
  await page.waitForURL("/patient");
  return { patientId, open: () => page.goto("/patient/access") };
}

const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

test("a patient allows a doctor, then turns access off", async ({ page }) => {
  const { patientId, open } = await openAccess(page);
  const t = accessTexts();
  const name = await askAsDoctor(patientId, "Nadia Test");
  await open();

  const request = card(page, fill(t.request.region, { name }));
  await expect(request).toContainText("Checking your eyes");
  await expect(request.getByText(t.request.verified)).toBeVisible();
  const scope = (key: keyof typeof t.scopes) =>
    request.getByRole("checkbox", { name: t.scopes[key], exact: true });
  await expect(scope("LABS")).toBeChecked();
  await expect(scope("MENTAL_HEALTH")).not.toBeChecked();

  // Nothing chosen can't be sent.
  const allow = request.getByRole("button", {
    name: fill(t.request.allow, { duration: t.durations[2] }),
  });
  await press(page, t.durations[2]);
  await scope("IMAGING").click();
  await scope("LABS").click();
  await expect(request.getByText(t.request.whatError)).toBeVisible();
  await expect(allow).toBeDisabled();
  await scope("LABS").click();
  await allow.click();

  await expect(request).toBeHidden();
  const active = card(page, t.active.title);
  const log = card(page, t.log.title);
  await expect(active).toContainText(name);
  await expect(active).toContainText(t.scopes.LABS);
  await expect(active).not.toContainText(t.scopes.IMAGING);
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await expect(log).toContainText(name);
  await expect(log).toContainText(t.log.what.LABS);
  expect(await db.consent.findFirst({ where: { patientId } })).toMatchObject({
    status: "ACTIVE",
    scopes: ["LABS"],
  });

  await press(page, fill(t.active.turnOffOne, { name }));
  const dialog = page.getByRole("alertdialog");
  await dialog
    .getByRole("button", { name: messages().settings.cancel })
    .click();
  await expect(active).toContainText(name);
  await press(page, fill(t.active.turnOffOne, { name }));
  await press(page, t.revoke.confirm);
  await expect(dialog).toBeHidden();
  await expect(active).toContainText(t.active.empty);
  await expect(log.getByRole("listitem")).toHaveCount(2);
  expect(await db.consent.findFirst({ where: { patientId } })).toMatchObject({
    status: "REVOKED",
  });
});

test("a patient declines a request", async ({ page }) => {
  const { patientId, open } = await openAccess(page);
  const t = accessTexts();
  await open();
  await expect(page.getByText(t.active.empty)).toBeVisible();
  await expect(page.getByText(t.log.empty)).toBeVisible();

  const name = await askAsDoctor(patientId, "Nadia Test");
  await open();
  await press(page, t.request.decline);
  await expect(
    page.getByText(fill(t.request.declined, { name })),
  ).toBeVisible();
  await expect(card(page, t.log.title).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText(t.active.empty)).toBeVisible();
});
