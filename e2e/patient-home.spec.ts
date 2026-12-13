import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  askAsDoctor,
  createPatient,
  press,
  setUpAccounts,
  signIn,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

async function openHome(
  page: Page,
  prepare?: (patientId: string, userId: string) => Promise<unknown>,
) {
  const { email, user } = await createPatient(page);
  await prepare?.(user.patient!.id, user.id);
  await signIn(page, email);
  await page.waitForURL("/patient");
}

const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

test("a new patient sees an empty home with what to do first", async ({
  page,
}) => {
  await openHome(page);
  const t = messages().patientHome;
  await expect(card(page, t.records)).toContainText(
    messages().records.empty.body,
  );
  await expect(card(page, t.visits)).toContainText(t.visitsBody);
  await expect(page.getByText(t.noMedicines)).toBeVisible();

  for (const [name, path] of [
    [t.upload, "/patient/lab-analyzer"],
    [t.book, "/patient/book"],
    [t.ai.ask, "/patient/ai-assistant"],
  ] as const) {
    await page
      .locator("#content")
      .getByRole("link", { name, exact: true })
      .click();
    await page.waitForURL(path);
    await page.goBack();
    await page.waitForURL("/patient");
  }
});

test("home shows the patient's own data and answers a request", async ({
  page,
}) => {
  let doctor = "";
  await openHome(page, async (patientId, createdById) => {
    const record = {
      patientId,
      createdById,
      source: "PATIENT_UPLOAD",
      occurredAt: new Date("2026-11-18"),
    } as const;
    await db.medicalRecord.create({
      data: {
        ...record,
        type: "ALLERGY",
        scope: "ALLERGIES",
        title: "Allergy to penicillin",
        allergy: {
          create: {
            allergen: "Penicillin",
            category: "DRUG",
            severity: "SEVERE",
          },
        },
      },
    });
    const { id: labReportId } = await db.medicalRecord.create({
      data: {
        ...record,
        type: "LAB_REPORT",
        scope: "LABS",
        title: "Sugar test",
        labReport: { create: {} },
      },
    });
    await db.labResult.create({
      data: {
        labReportId,
        patientId,
        testName: "HbA1c",
        valueNumeric: 5.8,
        unit: "%",
        flag: "NORMAL",
      },
    });
    doctor = await askAsDoctor(patientId, "Nadia Test");
  });
  const t = messages().patientHome;
  const tAccess = messages().access;
  await expect(page.getByText("Penicillin", { exact: false })).not.toHaveCount(
    0,
  );
  await expect(card(page, t.results)).toContainText("5.8 %");
  await expect(card(page, t.records)).toContainText("Sugar test");

  const request = card(page, tAccess.request.region.replace("{name}", doctor));
  await expect(request).toBeVisible();
  await press(page, tAccess.request.decline);
  await expect(
    page.getByText(tAccess.request.declined.replace("{name}", doctor)),
  ).toBeVisible();
  await expect(request).toBeHidden();
});
