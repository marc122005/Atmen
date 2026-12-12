import { expect, test } from "@playwright/test";

import {
  addLicense,
  chooseFile,
  createCode,
  createPatient,
  field,
  finishSignUp,
  PASSWORD,
  press,
  signIn,
  startSignUp,
  texts,
  uploadTexts,
  setUpAccounts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

test("a patient creates an account and signs in", async ({ page }) => {
  const { email, user } = await createPatient(page);
  expect(user.patient).toMatchObject({ fullName: "Test Person" });

  await signIn(page, email, "wrong password");
  await expect(page.getByText(texts().errors.SIGN_IN_FAILED)).toBeVisible();
  await signIn(page, email);
  await page.waitForURL("/patient");
  const session = await page.request.get("/api/auth/get-session");
  expect(await session.json()).toMatchObject({ user: { email } });
});

test("a doctor creates an account", async ({ page }) => {
  const email = await startSignUp(page, "DOCTOR");
  await field(page, "specialtyId").click();
  await page.getByRole("option").first().click();
  await addLicense(page);
  const user = await finishSignUp(page, email);
  expect(user).toMatchObject({ role: "DOCTOR", status: "PENDING" });
  expect(user.doctor).not.toBeNull();
});

test("a clinic creates an account", async ({ page }) => {
  const email = await startSignUp(page, "CLINIC");
  await field(page, "clinicNameAr").fill("عيادة تجريبية");
  await field(page, "clinicNameEn").fill("Test Clinic");
  await field(page, "areaId").click();
  await page.getByRole("option").first().click();
  await field(page, "addressLine").fill("1 Test Street");
  await addLicense(page);
  const user = await finishSignUp(page, email);
  expect(user).toMatchObject({ role: "CLINIC_OWNER", status: "PENDING" });
  expect(user.clinicsOwned).toHaveLength(1);
});

test("a license that is not a real document is refused", async ({ page }) => {
  const t = uploadTexts();
  await startSignUp(page, "DOCTOR");
  const types = "PDF, JPG, PNG";
  await chooseFile(page, "MZ", {
    name: "license.exe",
    mimeType: "application/x-msdownload",
  });
  await expect(
    page.getByText(t.problems.type.replace("{types}", types)),
  ).toBeVisible();

  // The same program, called .pdf.
  await chooseFile(page, "MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff\0\0");
  await expect(
    page.getByText(t.problems.WRONG_FILE.replace("{types}", types)),
  ).toBeVisible();
  await press(page, texts().signUp.submit);
  await expect(page.getByText(texts().fields.licenseFile.error)).toBeVisible();

  await addLicense(page);
  await expect(page.getByText("license.pdf")).toBeVisible();
  await expect(page.getByText(texts().fields.licenseFile.error)).toBeHidden();
});

test("a form with mistakes explains each one and sends nothing", async ({
  page,
}) => {
  const t = texts();
  let isSent = false;
  page.on("request", (request) => {
    isSent ||= request.url().includes("/api/auth/sign-up");
  });
  await page.goto("/sign-up");
  await field(page, "nationalId").fill("123");
  await press(page, t.signUp.submit);
  for (const name of [
    "name",
    "email",
    "nationalId",
    "phone",
    "dateOfBirth",
  ] as const) {
    await expect(page.getByText(t.fields[name].error)).toBeVisible();
    await expect(field(page, name)).toHaveAttribute("aria-invalid", "true");
  }
  await expect(page.getByText(t.fields.agreesToTerms.error)).toBeVisible();
  expect(isSent).toBe(false);
});

test("two-step verification is turned on and then asked for", async ({
  page,
}) => {
  const t = texts();
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");

  await page.goto("/two-step/setup");
  await field(page, "password").fill(PASSWORD);
  await press(page, t.setup.continue);
  const key = await page.locator("code").innerText();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.setup.turnOn);
  await expect(
    page.getByRole("heading", { name: t.setup.doneTitle }),
  ).toBeVisible();
  const backupCode = await page.locator("main li").first().innerText();

  await page.context().clearCookies({ name: /session|two_factor/ });
  await signIn(page, email);
  await page.waitForURL("/two-step");
  await page.getByLabel(t.fields.code.label).fill("000000");
  await press(page, t.twoStep.submit);
  await expect(page.getByText(t.errors.CODE_FAILED)).toBeVisible();
  await page.getByLabel(t.fields.code.label).fill(createCode(key));
  await press(page, t.twoStep.submit);
  await page.waitForURL("/patient");

  await page.context().clearCookies({ name: /session|two_factor/ });
  await signIn(page, email);
  await page.waitForURL("/two-step");
  await press(page, t.twoStep.useBackup);
  await field(page, "backupCode").fill(backupCode);
  await press(page, t.twoStep.submit);
  await page.waitForURL("/patient");
});

test("a forgotten password is replaced", async ({ page }) => {
  const t = texts();
  const { email, user } = await createPatient(page);
  await page.goto("/forgot-password");
  await field(page, "email").fill(email);
  await press(page, t.forgot.submit);
  await expect(page.getByText(email)).toBeVisible();

  // The link in the email opens this address.
  const { identifier } = await db.verification.findFirstOrThrow({
    where: { value: user.id },
  });
  const token = identifier.replace("reset-password:", "");
  await page.goto(
    `/api/auth/reset-password/${token}?callbackURL=%2Freset-password`,
  );
  await field(page, "newPassword").fill("another password");
  await field(page, "confirmPassword").fill("a different one");
  await press(page, t.reset.submit);
  await expect(page.getByText(t.fields.confirmPassword.error)).toBeVisible();
  await field(page, "confirmPassword").fill("another password");
  await press(page, t.reset.submit);
  await expect(page.getByText(t.signIn.passwordChanged)).toBeVisible();
  await signIn(page, email, "another password");
  await page.waitForURL("/patient");

  // It works once.
  await page.goto(
    `/api/auth/reset-password/${token}?callbackURL=%2Freset-password`,
  );
  await expect(page.getByText(t.reset.invalid)).toBeVisible();
});
