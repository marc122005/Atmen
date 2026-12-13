import { randomInt } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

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

/** A lab report, a scan and an allergy. */
async function addFile(patientId: string, createdById: string) {
  const common = {
    patientId,
    createdById,
    occurredAt: new Date("2026-03-10T10:00:00Z"),
    source: "PATIENT_UPLOAD" as const,
  };
  await db.medicalRecord.create({
    data: { ...common, type: "LAB_REPORT", scope: "LABS", title: "Lipid test" },
  });
  await db.medicalRecord.create({
    data: { ...common, type: "IMAGING", scope: "IMAGING", title: "Chest scan" },
  });
  await db.medicalRecord.create({
    data: {
      ...common,
      type: "ALLERGY",
      scope: "ALLERGIES",
      title: "Penicillin",
      allergy: {
        create: {
          allergen: "Penicillin",
          category: "DRUG",
          severity: "SEVERE",
          isActive: true,
        },
      },
    },
  });
}

const openTab = (page: Page, name: string) =>
  page
    .getByRole("group", { name: messages().patientFile.tabs.label })
    .getByRole("button", { name, exact: true })
    .click();

test("a doctor asks, opens what is shared, and loses it when it is turned off", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = messages();
  const { doctorId } = await makeDoctor(page);
  const context = await browser.newContext({
    extraHTTPHeaders: {
      "X-Forwarded-For": `203.0.${randomInt(256)}.${randomInt(256)}`,
    },
  });
  const patientPage = await context.newPage();
  const { email, user } = await createPatient(patientPage);
  const patientId = user.patient!.id;
  await addFile(patientId, user.id);
  const startsAt = new Date(Date.now() - 60 * 1000);
  await db.appointment.create({
    data: {
      doctorId,
      patientId,
      bookedById: user.id,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status: "CHECKED_IN",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    },
  });

  await page.goto("/doctor/patients");
  await expect(page.getByText(t.patients.empty)).toBeVisible();
  await press(page, t.patients.request);
  const sheet = page.getByRole("dialog");
  await press(page, t.requestAccess.send);
  await expect(sheet.getByText(t.requestAccess.whatError)).toBeVisible();
  await sheet.getByRole("combobox").click();
  await page.getByRole("option", { name: "Test Person" }).click();
  await sheet.getByText(t.access.scopes.LABS, { exact: true }).click();
  await sheet.getByRole("textbox").fill("To follow up your cholesterol");
  await press(page, t.requestAccess.send);
  await expect(page.getByText(t.requestAccess.sent)).toBeVisible();
  // Nothing is open until the patient says yes.
  await page.goto(`/doctor/patient-record/${patientId}`);
  await expect(page.getByText(t.patientFile.notShared.title)).toBeVisible();
  // One try is one line in the patient's log.
  const tries = { patientId, action: "RECORD_VIEWED" as const };
  expect(await db.auditLog.count({ where: tries })).toBe(1);

  await signIn(patientPage, email);
  await patientPage.waitForURL("/patient");
  await patientPage.goto("/patient/access");
  await patientPage
    .getByRole("button", {
      name: t.access.request.allow.replace("{duration}", t.access.durations[7]),
    })
    .click();

  await page.goto("/doctor/patients");
  await page.getByRole("link", { name: "Test Person" }).click();
  await page.waitForURL(`/doctor/patient-record/${patientId}`);
  const main = page.locator("#content");
  await expect(main.getByText("Lipid test")).toBeVisible();
  await expect(main).not.toContainText("Chest scan");
  await expect(main).not.toContainText("Penicillin");
  await openTab(page, t.patientFile.tabs.scans);
  await expect(
    main.getByText(
      t.patientFile.locked.title.replace("{scopes}", t.access.scopes.IMAGING),
    ),
  ).toBeVisible();
  await openTab(page, t.patientFile.tabs.labs);
  await main
    .getByRole("button", {
      name: t.records.openOne.replace("{title}", "Lipid test"),
    })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Lipid test" }),
  ).toBeVisible();

  const turnOff = patientPage.getByRole("button", {
    name: t.access.active.turnOff,
  });
  await patientPage.reload();
  await turnOff.click();
  await patientPage
    .getByRole("alertdialog")
    .getByRole("button", { name: t.access.revoke.confirm })
    .click();
  await expect(turnOff).toBeHidden();
  await page.reload();
  await expect(page.getByText(t.patientFile.notShared.title)).toBeVisible();
  await expect(main).not.toContainText("Lipid test");
  await context.close();
});
