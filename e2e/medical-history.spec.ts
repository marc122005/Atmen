import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  chooseFile,
  createPatient,
  press,
  setUpAccounts,
  signIn,
  uploadTexts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const recordTexts = () => messages().records;

async function openTimeline(page: Page) {
  const { email, user } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  const reload = () => page.goto("/patient/medical-history");
  await reload();
  return { userId: user.id, patientId: user.patient!.id, reload };
}

const choose = async (page: Page, label: string, option: string) => {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
const row = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ hasText: title });
const openRow = (page: Page, title: string) =>
  press(page, recordTexts().openOne.replace("{title}", title));
const search = (page: Page) =>
  page.getByRole("searchbox", { name: messages().portals.search });

/** Past the form: enough rows to filter, and more than one page. */
const addRows = (
  { userId, patientId }: { userId: string; patientId: string },
  rows: { title: string; date: string }[],
) =>
  db.medicalRecord.createMany({
    data: rows.map(({ title, date }) => ({
      patientId,
      createdById: userId,
      type: "VISIT_NOTE",
      scope: "VISITS",
      source: "PATIENT_UPLOAD",
      title,
      occurredAt: new Date(`${date}T10:00:00Z`),
    })),
  });

test("a patient adds a lab result with a PDF, finds it and opens it", async ({
  page,
  context,
}) => {
  const { patientId } = await openTimeline(page);
  const t = recordTexts();
  await expect(page.getByText(t.empty.title)).toBeVisible();

  await press(page, t.add);
  const form = page.getByRole("dialog", { name: t.form.title });
  await press(page, t.form.save);
  await expect(form.getByText(t.form.nameError)).toBeVisible();
  await form.getByLabel(t.form.name.LAB_REPORT).fill("Blood sugar");
  await form.getByLabel(t.form.labName).fill("Al-Borg");
  await form.getByLabel(t.form.date, { exact: true }).fill("2026-03-10");
  await chooseFile(page, "%PDF-1.4\n%%EOF\n", {
    name: "sugar.pdf",
    mimeType: "application/pdf",
  });
  await expect(form.getByText(uploadTexts().done)).toBeVisible();
  await press(page, t.form.save);

  await expect(form).toBeHidden();
  await expect(page.getByText(t.form.saved)).toBeVisible();
  await expect(row(page, "Blood sugar")).toContainText("Al-Borg");
  await expect(
    page.getByRole("heading", { level: 2, name: /2026/ }),
  ).toBeVisible();

  await openRow(page, "Blood sugar");
  const details = page.getByRole("dialog", { name: "Blood sugar" });
  const link = context.waitForEvent("request", (request) =>
    request.url().includes("/storage/v1/object/sign/records/"),
  );
  await details
    .getByRole("button", {
      name: t.details.openFile.replace("{name}", "sugar.pdf"),
    })
    .click();
  expect((await (await link).response())?.status()).toBe(200);

  const log = await db.auditLog.findMany({
    where: { patientId },
    orderBy: { createdAt: "asc" },
    select: { action: true },
  });
  expect(log.map(({ action }) => action)).toEqual([
    "RECORD_CREATED",
    "RECORD_VIEWED",
    "FILE_URL_ISSUED",
  ]);
});

test("every type has its own questions, and an allergy says how bad it is", async ({
  page,
}) => {
  await openTimeline(page);
  const t = recordTexts();
  await press(page, t.add);
  const form = page.getByRole("dialog", { name: t.form.title });
  for (const [type, question] of [
    ["IMAGING", t.form.modality],
    ["DIAGNOSIS", t.form.clinicalStatus],
    ["MEDICATION", t.form.dose],
    ["ALLERGY", t.form.category],
  ] as const) {
    await choose(page, t.form.type, t.types[type]);
    await expect(form.getByLabel(question, { exact: true })).toBeVisible();
  }
  await form.getByLabel(t.form.name.ALLERGY).fill("Penicillin");
  await press(page, t.form.save);
  await expect(form.getByText(t.form.severityError)).toBeVisible();
  await choose(page, t.form.category, t.category.DRUG);
  await choose(page, t.form.severity, t.severity.SEVERE);
  await press(page, t.form.save);
  await expect(
    row(page, "Penicillin").getByText(t.severity.SEVERE),
  ).toBeVisible();

  await press(page, t.add);
  await choose(page, t.form.type, t.types.PRESCRIPTION);
  await form.getByLabel(t.form.name.PRESCRIPTION).fill("From Dr. Karim");
  await press(page, t.form.save);
  await expect(row(page, "From Dr. Karim")).toBeVisible();

  const filters = page.getByRole("group", { name: t.filters.label });
  await filters.getByRole("button", { name: t.filters.medicines }).click();
  await expect(row(page, "Penicillin")).toBeHidden();
  await expect(row(page, "From Dr. Karim")).toBeVisible();
  await filters.getByRole("button", { name: t.filters.labs }).click();
  await expect(page.getByText(t.noMatch.title)).toBeVisible();
  await press(page, t.noMatch.clear);
  await expect(row(page, "Penicillin")).toBeVisible();
});

test("dates and search narrow the timeline, and stay out of the URL", async ({
  page,
}) => {
  const patient = await openTimeline(page);
  await addRows(patient, [
    { title: "Headache", date: "2026-03-10" },
    { title: "Back pain", date: "2026-02-10" },
  ]);
  await patient.reload();
  const t = recordTexts();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(2);
  const from = page.getByLabel(t.dates.from, { exact: true });
  const to = page.getByLabel(t.dates.to, { exact: true });
  await from.fill("2026-03-10");
  await expect(row(page, "Back pain")).toBeHidden();
  await expect(row(page, "Headache")).toBeVisible();
  await to.fill("2026-03-01");
  await expect(page.getByText(t.dates.error)).toBeVisible();
  await press(page, t.dates.clear);
  await expect(row(page, "Back pain")).toBeVisible();

  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await search(page).fill("headache");
  await expect(row(page, "Back pain")).toBeHidden();
  await expect(row(page, "Headache")).toBeVisible();
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.join()).not.toContain("headache");
  expect(page.url()).not.toContain("headache");
});

test("older records load on request, also on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const patient = await openTimeline(page);
  await addRows(
    patient,
    Array.from({ length: 21 }, (_, index) => ({
      title: `Note ${index + 1}.`,
      date: `2026-01-${String(index + 1).padStart(2, "0")}`,
    })),
  );
  await patient.reload();
  await expect(row(page, "Note 21.")).toBeVisible();
  await expect(row(page, "Note 1.")).toBeHidden();
  await press(page, recordTexts().more);
  await expect(row(page, "Note 1.")).toBeVisible();
  await search(page).fill("Note 7.");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a timeline or record that can't load can be tried again", async ({
  page,
}) => {
  const patient = await openTimeline(page);
  await addRows(patient, [{ title: "Headache", date: "2026-03-10" }]);
  const t = recordTexts();
  const slow = { timeout: 20_000 };
  await page.route("**/api/trpc/**", (route) => route.abort());
  await patient.reload();
  // Failed requests are tried again a few times first.
  await expect(page.getByText(t.loadFailed)).toBeVisible(slow);
  await page.unroute("**/api/trpc/**");
  await press(page, t.retry);
  await expect(row(page, "Headache")).toBeVisible();

  await page.route("**/api/trpc/**", (route) => route.abort());
  await openRow(page, "Headache");
  const details = page.getByRole("dialog", { name: "Headache" });
  await expect(details.getByText(t.details.loadFailed)).toBeVisible(slow);
  await page.unroute("**/api/trpc/**");
  await details.getByRole("button", { name: t.retry }).click();
  await expect(details.getByText(t.byYou)).toBeVisible();
});

const getActions = async (patientId: string) =>
  (
    await db.auditLog.findMany({
      where: { patientId },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    })
  ).map(({ action }) => action);

test("a patient corrects their own record and still sees the old version", async ({
  page,
}) => {
  const { patientId } = await openTimeline(page);
  const t = recordTexts();
  const c = t.correction;
  await press(page, t.add);
  await page.getByLabel(t.form.name.LAB_REPORT).fill("Blood suger");
  await page.getByLabel(t.form.labName).fill("Al-Borg");
  await chooseFile(page, "%PDF-1.4\n%%EOF\n", {
    name: "sugar.pdf",
    mimeType: "application/pdf",
  });
  await expect(page.getByText(uploadTexts().done)).toBeVisible();
  await press(page, t.form.save);

  await press(page, t.requestCorrection);
  await expect(page.getByText(c.choosing)).toBeVisible();
  await press(page, c.chooseOne.replace("{title}", "Blood suger"));
  const form = page.getByRole("dialog");
  const name = form.getByLabel(t.form.name.LAB_REPORT);
  await expect(name).toHaveValue("Blood suger");
  await expect(form.getByLabel(t.form.labName)).toHaveValue("Al-Borg");
  await expect(form.getByText("sugar.pdf")).toBeVisible();
  await name.fill("Blood sugar");
  await press(page, c.save);
  await expect(form.getByText(c.reasonError)).toBeVisible();
  await form.getByLabel(c.reason).fill("Spelling");
  await press(page, c.save);

  await expect(page.getByText(c.saved)).toBeVisible();
  await expect(row(page, "Blood sugar")).toBeVisible();
  await expect(row(page, "Blood suger")).toBeHidden();

  await openRow(page, "Blood sugar");
  const details = page.getByRole("dialog");
  await expect(details.getByText("Spelling")).toBeVisible();
  await expect(details.getByText("sugar.pdf")).toBeVisible();
  await press(page, c.seePrevious);
  await expect(details.getByText(c.isPrevious)).toBeVisible();
  await expect(
    details.getByRole("heading", { name: "Blood suger" }),
  ).toBeVisible();
  await expect(details.getByRole("button", { name: c.directly })).toBeHidden();
  await press(page, c.seeNewer);
  await expect(details.getByText("Spelling")).toBeVisible();

  expect(await getActions(patientId)).toEqual([
    "RECORD_CREATED",
    "RECORD_VIEWED",
    "RECORD_AMENDED",
    "RECORD_VIEWED",
    "RECORD_VIEWED",
    "RECORD_VIEWED",
  ]);
});

test("a patient asks the doctor to correct a doctor's record", async ({
  page,
}) => {
  const { patientId, reload } = await openTimeline(page);
  const doctor = await db.doctor.findFirstOrThrow({
    where: { user: { email: { not: { startsWith: "e2e-" } } } },
  });
  await db.medicalRecord.create({
    data: {
      patientId,
      createdById: doctor.userId,
      doctorId: doctor.id,
      type: "VISIT_NOTE",
      scope: "VISITS",
      source: "DOCTOR",
      title: "Check-up",
      occurredAt: new Date("2026-03-10T10:00:00Z"),
    },
  });
  await reload();
  const c = recordTexts().correction;
  await openRow(page, "Check-up");
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: c["by-asking"] }).click();
  await press(page, c.send);
  await expect(panel.getByText(c.reasonError)).toBeVisible();
  await panel.getByLabel(c.askReason).fill("It was another day");
  await press(page, c.send);
  await expect(page.getByText(c.sent)).toBeVisible();

  await openRow(page, "Check-up");
  await expect(panel.getByText("It was another day")).toBeVisible();
  await expect(panel.getByText(c.OPEN.split("{date}")[0]!)).toBeVisible();
  await expect(
    panel.getByRole("button", { name: c["by-asking"] }),
  ).toBeHidden();
});

test("a patient downloads their records as a PDF", async ({ page }) => {
  const patient = await openTimeline(page);
  await addRows(patient, [{ title: "صداع شديد", date: "2026-03-10" }]);
  const t = recordTexts();
  await page.route("**/api/trpc/medicalRecord.export**", (route) =>
    route.abort(),
  );
  await press(page, t.exportPdf);
  await expect(page.getByText(t.exportFailed)).toBeVisible();
  await page.unroute("**/api/trpc/medicalRecord.export**");

  const download = page.waitForEvent("download");
  await press(page, t.exportPdf);
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^atmen-records-\d{4}-\d\d-\d\d\.pdf$/,
  );
  const content = await readFile(await file.path());
  expect(content.subarray(0, 5).toString()).toBe("%PDF-");
  expect(await getActions(patient.patientId)).toEqual(["RECORD_EXPORTED"]);
});
