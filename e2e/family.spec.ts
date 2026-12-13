import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { createPatient, press, setUpAccounts, signIn } from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const texts = () => messages().family;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function openFamily(page: Page) {
  const { email, user } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await page.goto("/patient/family");
  return { email, userId: user.id, patientId: user.patient!.id };
}

test("a parent adds a child and manages the child's records", async ({
  page,
}) => {
  const { userId } = await openFamily(page);
  const t = texts();
  const records = messages().records;
  await expect(page.getByText(t.members.empty)).toBeVisible();

  await press(page, t.add);
  await press(page, t.form.save);
  await expect(page.getByText(t.form.nameError)).toBeVisible();
  await page.getByLabel(t.form.name, { exact: true }).fill("Youssef");
  await page.getByLabel(t.form.dateOfBirth, { exact: true }).fill("2019-05-01");
  await choose(page, t.form.sex, t.form.sexes.MALE);
  await press(page, t.form.save);
  await expect(
    page.getByText(fill(t.form.added, { name: "Youssef" })),
  ).toBeVisible();
  await expect(card(page, t.tree.title)).toContainText("Youssef");
  await expect(card(page, t.members.title)).toContainText(t.members.guardian);

  // Something a clinic marked as private.
  const child = await db.patient.findFirstOrThrow({
    where: { createdById: userId, userId: null },
  });
  await db.medicalRecord.create({
    data: {
      patientId: child.id,
      createdById: userId,
      type: "VISIT_NOTE",
      scope: "MENTAL_HEALTH",
      sensitivity: "RESTRICTED",
      source: "DOCTOR",
      occurredAt: new Date(),
      title: "Isolated visit",
      clinicalNote: { create: {} },
    },
  });

  await page
    .getByRole("link", {
      name: fill(t.members.openFileOne, { name: "Youssef" }),
    })
    .click();
  await page.waitForURL(`/patient/family/${child.id}`);
  await expect(
    page.getByRole("heading", {
      name: fill(t.file.title, { name: "Youssef" }),
    }),
  ).toBeVisible();
  await expect(page.getByText(records.emptyFamily.title)).toBeVisible();

  await press(page, records.add);
  await choose(page, records.form.type, records.types.NOTE);
  await page
    .getByLabel(records.form.name.VISIT_NOTE, { exact: true })
    .fill("High fever");
  await press(page, records.form.save);
  await expect(page.getByText(records.form.saved)).toBeVisible();
  await expect(page.getByRole("heading", { name: "High fever" })).toBeVisible();
  await expect(page.getByText("Isolated visit")).toBeHidden();

  // The parent's own timeline stays their own.
  await page.goto("/patient/medical-history");
  await expect(page.getByText(records.empty.title)).toBeVisible();
});

test("two relatives link, and one lets the other see labs", async ({
  page,
  browser,
}) => {
  const t = texts();
  const { patientId } = await openFamily(page);
  await db.patient.update({
    where: { id: patientId },
    data: { fullName: "Mona Test" },
  });
  const occurredAt = new Date();
  for (const [title, scope] of [
    ["Shared lab", "LABS"],
    ["Own visit", "VISITS"],
  ] as const)
    await db.medicalRecord.create({
      data: {
        patientId,
        createdById: (
          await db.patient.findUniqueOrThrow({ where: { id: patientId } })
        ).createdById,
        type: "VISIT_NOTE",
        scope,
        source: "PATIENT_UPLOAD",
        occurredAt,
        title,
        clinicalNote: { create: {} },
      },
    });

  const context = await browser.newContext({
    ...test.info().project.use,
    storageState: await page.context().storageState(),
  });
  const other = await context.newPage();
  await context.clearCookies({ name: /session/ });
  const relative = await openFamily(other);
  await db.patient.update({
    where: { id: relative.patientId },
    data: { fullName: "Ahmed Test" },
  });

  await press(page, t.add);
  await page.getByRole("radio", { name: t.form.invite }).click();
  await page.getByLabel(t.form.email, { exact: true }).fill(relative.email);
  await choose(page, t.form.relationship, t.relationships.SPOUSE_ANY);
  await press(page, t.form.send);
  await expect(page.getByText(t.form.sent)).toBeVisible();

  await other.reload();
  const invitation = card(
    other,
    fill(t.invitation.region, { name: "Mona Test" }),
  );
  await invitation
    .getByRole("button", { name: t.invitation.accept, exact: true })
    .click();
  await expect(card(other, t.members.title)).toContainText("Mona Test");
  await expect(card(other, t.members.title)).toContainText(
    t.members.linkedBadge,
  );
  await expect(
    other.getByRole("link", {
      name: fill(t.members.openFileOne, { name: "Mona Test" }),
    }),
  ).toBeHidden();

  // Being linked shows nothing. The patient chooses what to share.
  await page.reload();
  await press(page, fill(t.members.changeOne, { name: "Ahmed Test" }));
  await page.getByRole("radio", { name: t.access.VIEWHint }).click();
  await page
    .getByRole("checkbox", { name: messages().access.scopes.LABS })
    .click();
  await press(page, t.access.save);
  await expect(
    page.getByText(fill(t.access.saved, { name: "Ahmed Test" })),
  ).toBeVisible();

  await other.reload();
  await other
    .getByRole("link", {
      name: fill(t.members.openFileOne, { name: "Mona Test" }),
    })
    .click();
  await expect(
    other.getByRole("heading", { name: "Shared lab" }),
  ).toBeVisible();
  await expect(other.getByText("Own visit")).toBeHidden();
  await expect(
    other.getByRole("button", { name: messages().records.add, exact: true }),
  ).toBeHidden();

  await page.goto("/patient/access");
  await expect(card(page, messages().access.log.title)).toContainText(
    "Ahmed Test",
  );

  await page.goto("/patient/family");
  await press(page, fill(t.members.changeOne, { name: "Ahmed Test" }));
  await press(page, t.access.remove);
  await press(page, t.remove.confirm);
  await expect(page.getByText(t.members.empty)).toBeVisible();
  await other.reload();
  await expect(other.getByText(t.file.notFound)).toBeVisible();
  await context.close();
});

test("an illness of a parent shows up as a family risk", async ({ page }) => {
  await openFamily(page);
  const t = texts();
  const name = test.info().project.name === "ar" ? "سكر" : "Diabetes";
  await press(page, t.history.add);
  await choose(page, t.history.relationship, t.relationships.PARENT_ANY);
  await page.getByLabel(t.history.condition, { exact: true }).fill(name);
  await press(page, t.history.save);
  await expect(page.getByText(t.history.saved)).toBeVisible();
  const risks = card(page, t.risks.title);
  await expect(risks).toContainText(t.risks.conditions.diabetes);
  await expect(risks).toContainText(t.relationships.PARENT_ANY);

  await press(page, fill(t.history.remove, { condition: name }));
  await press(page, t.history.confirm);
  await expect(page.getByText(t.history.removed)).toBeVisible();
  await expect(risks).toContainText(t.risks.empty);
});
