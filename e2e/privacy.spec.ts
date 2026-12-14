import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import sharp from "sharp";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import {
  createPatient,
  field,
  PASSWORD,
  press,
  setUpAccounts,
  signIn,
  texts,
  uploadTexts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

test("the privacy policy and terms say that records are locked, not deleted", async ({
  page,
}) => {
  const t = messages().legal;
  await page.goto("/sign-up");
  const [policy] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: t.privacy.title }).click(),
  ]);
  await expect(
    policy.getByRole("heading", { level: 1, name: t.privacy.title }),
  ).toBeVisible();
  const [, kept] = t.privacy.sections.keeping.text.split("\n");
  await expect(policy.getByText(kept!)).toBeVisible();
  await policy.getByRole("link", { name: t.terms.title }).click();
  await policy.waitForURL("/terms");
  await expect(
    policy.getByRole("heading", { level: 1, name: t.terms.title }),
  ).toBeVisible();
});

test("a patient downloads everything, then closes the account", async ({
  page,
}) => {
  const { email, user } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");

  await page.goto("/patient/settings");
  const t = messages().settings.privacy;
  const picture = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  await page.locator('input[type="file"]').setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: picture,
  });
  await expect(page.getByText(uploadTexts().done)).toBeVisible();
  await press(page, messages().settings.profile.save);
  await expect(page.getByText(messages().settings.profile.saved)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    press(page, t.export.start),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^atmen-data-\d{4}-\d\d-\d\d\.zip$/,
  );
  const zip = unzipSync(await readFile(await download.path()));
  expect(Object.keys(zip).sort()).toEqual([
    "data.json",
    "files/001-me.png",
    "records.pdf",
  ]);
  expect((await sharp(zip["files/001-me.png"]).metadata()).width).toBe(64);
  expect(strFromU8(zip["records.pdf"]!.slice(0, 5))).toBe("%PDF-");
  expect(JSON.parse(strFromU8(zip["data.json"]!))).toMatchObject({
    account: { email },
  });
  await expect(page.getByText(t.export.done)).toBeVisible();

  await press(page, t.close.start);
  const dialog = page.getByRole("alertdialog", { name: t.close.ask });
  await field(page, "password").fill("wrong password");
  await press(page, t.close.confirm);
  await expect(dialog.getByText(texts().errors.INVALID_PASSWORD)).toBeVisible();
  await field(page, "password").fill(PASSWORD);
  await press(page, t.close.confirm);
  await page.waitForURL("/sign-in?account=closed");
  await expect(page.getByText(texts().signIn.accountClosed)).toBeVisible();

  expect(
    await db.patient.findUniqueOrThrow({ where: { userId: user.id } }),
  ).toMatchObject({ lockedAt: expect.any(Date) });
  await signIn(page, email);
  await expect(page.getByText(texts().errors.SIGN_IN_FAILED)).toBeVisible();
});
