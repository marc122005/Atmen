import { readFile } from "node:fs/promises";

import { expect, type Locator, type Page, test } from "@playwright/test";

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

const type = (form: Locator, label: string, text: string) =>
  form.getByRole("textbox", { name: label, exact: true }).fill(text);

async function expectPdf(page: Page) {
  const download = page.waitForEvent("download");
  await press(page, messages().prescription.print);
  const file = await download;
  // No name of a person (PRIV-04).
  expect(file.suggestedFilename()).toMatch(
    /^atmen-prescription-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe(
    "%PDF-",
  );
}

test("a doctor writes a prescription and a note with a private part, and the patient reads them", async ({
  page,
  browser,
}) => {
  test.slow();
  const t = messages();
  const form = t.writeRecord.PRESCRIPTION;
  const note = t.writeRecord.VISIT_NOTE;
  const { doctorId, userId } = await makeDoctor(page);
  const context = await browser.newContext();
  const patientPage = await context.newPage();
  const { email, user } = await createPatient(patientPage);
  const patientId = user.patient!.id;
  await db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctorId,
      requestedById: userId,
      status: "ACTIVE",
      scopes: ["PRESCRIPTIONS", "VISITS"],
      startsAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  await page.goto(`/doctor/patient-record/${patientId}`);
  const main = page.locator("#content");
  const sheet = page.getByRole("dialog");
  // Only what is shared can be written.
  await expect(
    main.getByRole("button", { name: t.writeRecord.DIAGNOSIS.open }),
  ).toHaveCount(0);

  await press(page, form.open);
  await expect(sheet.getByText(form.allergies.notShared)).toBeVisible();
  await press(page, t.writeRecord.save);
  await expect(sheet.getByText(form.drugNameError)).toBeVisible();
  await type(sheet, form.drugName, "Atorvastatin");
  await type(sheet, form.strength, "20 mg");
  // On an Arabic page this would otherwise be read as "mg 20".
  await expect(
    sheet.getByRole("textbox", { name: form.strength, exact: true }),
  ).toHaveCSS("direction", "ltr");
  await type(sheet, form.dose, "1 tablet");
  await type(sheet, form.frequency, "Every night");
  await sheet.getByRole("spinbutton").fill("30");
  await press(page, t.writeRecord.save);
  await expect(main.getByText(t.writeRecord.saved)).toBeVisible();
  await expect(main.getByText("Atorvastatin 20 mg")).toBeVisible();
  await expectPdf(page);

  await press(page, note.open);
  await type(sheet, note.name, "Follow-up visit");
  await type(sheet, note.details, "Walk every day");
  await type(sheet, note.privateNote, "Worried about money");
  await press(page, t.writeRecord.save);
  const openNote = {
    name: t.records.openOne.replace("{title}", "Follow-up visit"),
  };
  await main.getByRole("button", openNote).click();
  await expect(sheet.getByText("Worried about money")).toBeVisible();

  await signIn(patientPage, email);
  await patientPage.waitForURL("/patient");
  await patientPage.goto("/patient/medical-history");
  const details = patientPage.getByRole("dialog");
  await patientPage.getByRole("button", openNote).click();
  await expect(details.getByText("Walk every day")).toBeVisible();
  await expect(details).not.toContainText("Worried about money");
  await expect(details).not.toContainText(t.records.details.privateNote);
  await patientPage.keyboard.press("Escape");
  await patientPage
    .getByRole("button", {
      name: t.records.openOne.replace("{title}", "Atorvastatin 20 mg"),
    })
    .click();
  await expect(details.getByText("Every night")).toBeVisible();
  await expectPdf(patientPage);
  await context.close();
});
