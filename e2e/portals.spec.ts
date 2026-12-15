import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { type Portal, PORTALS } from "../src/lib/portals";
import {
  addLicense,
  createPatient,
  digits,
  field,
  finishSignUp,
  PASSWORD,
  press,
  signIn,
  startSignUp,
  turnOnTwoStep,
  texts,
  setUpAccounts,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);
const portalTexts = () => messages().portals;

const ROLE_OF = {
  patient: "PATIENT",
  doctor: "DOCTOR",
  clinic: "CLINIC_OWNER",
  admin: "ADMIN",
} as const;

/** Signs in as a patient, then changes the account like an admin would. */
async function signInTo(page: Page, portal: Portal, twoFactorEnabled = true) {
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await db.user.update({
    where: { email },
    data: {
      role: ROLE_OF[portal],
      twoFactorEnabled,
      // Every doctor has one since they signed up.
      doctor:
        portal === "doctor"
          ? {
              create: {
                licenseNumber: `E2E-${digits(10)}`,
                verificationStatus: "APPROVED",
              },
            }
          : undefined,
    },
  });
  return { email };
}

for (const portal of ["patient", "doctor", "clinic", "admin"] as const) {
  test(`the ${portal} portal has every page, for its own people only`, async ({
    page,
  }) => {
    await signInTo(page, portal);
    const t = portalTexts();
    const names: Record<string, string> = t[portal];
    // Screens that are built have their own heading.
    const headings: Record<string, string | RegExp> =
      portal === "patient"
        ? {
            // The test account is called "Test Person".
            home: messages().patientHome.title.replace("{name}", "Test"),
            settings: messages().settings.title,
            medicalHistory: messages().records.title,
            access: messages().access.title,
            emergencyCard: messages().emergencyCard.title,
            family: messages().family.title,
            book: messages().booking.title,
            calendar: messages().patientCalendar.title,
          }
        : portal === "doctor"
          ? {
              settings: messages().doctorProfile.title,
              // "Good morning, Dr. Test", and the dates of this week.
              home: /Test/,
              schedule: /\d/,
              patients:
                messages() === ar
                  ? "لسه مفيش مرضى مشاركين سجلاتهم معاك"
                  : "No patients share their records with you yet",
              patientRecord: messages().patientFile.choose.title,
              requests:
                messages() === ar ? "مفيش طلبات جديدة" : "No new requests",
            }
          : portal === "admin"
            ? {
                // With a number in it.
                home: messages().adminPlatform.titles.home,
                security: messages().adminPlatform.titles.security,
                settings: messages().adminPlatform.titles.settings,
                clinics: /./,
                aiSafety: messages().adminAudit.title,
                users: /./,
                verifications: /./,
              }
            : {};
    const sidebar = page.getByRole("navigation", { name: t.menu });

    await page.goto("/start");
    await page.waitForURL(PORTALS[portal].home);
    for (const [key, path] of Object.entries(PORTALS[portal])) {
      await sidebar
        .getByRole("link", { name: names[key], exact: true })
        .click();
      await page.waitForURL(path);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: headings[key] ?? names[key],
          exact: true,
        }),
      ).toBeVisible();
      await expect(sidebar.locator("[aria-current=page]")).toHaveText(
        names[key]!,
      );
      const response = await page.request.get(path);
      const caching = response.headers()["cache-control"];
      // `next dev` always leaves out "private".
      expect(caching).toContain("no-store");
      if (process.env.CI) expect(caching).toContain("private");
    }

    for (const other of Object.values(PORTALS)) {
      if (other.home === PORTALS[portal].home) continue;
      await page.goto(other.settings);
      await page.waitForURL(PORTALS[portal].home);
    }
  });
}

test("nobody gets in without signing in, or after signing out", async ({
  page,
}) => {
  for (const { home } of Object.values(PORTALS)) {
    await page.goto(home);
    await page.waitForURL("/sign-in");
  }
  await signInTo(page, "patient");
  await press(page, portalTexts().signOut);
  await page.waitForURL("/sign-in");
  await page.goto("/patient");
  await page.waitForURL("/sign-in");
});

test("signing out never says that someone was away", async ({ page }) => {
  await signInTo(page, "patient");
  // The page asks about the session as it opens, and only hears back once the session is gone.
  let endSession: () => void = () => undefined;
  const isEnded = new Promise<void>((resolve) => (endSession = resolve));
  await page.route("**/api/auth/get-session", async (route) => {
    await isEnded;
    await route.continue();
  });
  await page.route(
    "**/api/auth/sign-out",
    async (route) => {
      const response = await route.fetch();
      const isAnswered = page.waitForResponse("**/api/auth/get-session");
      endSession();
      await isAnswered;
      // Time for the page to act on that answer, as it would on a slow connection.
      await page.waitForTimeout(500);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const isAsked = page.waitForRequest("**/api/auth/get-session");
  await page.goto("/patient");
  await isAsked;
  await press(page, portalTexts().signOut);
  await page.waitForURL(/\/sign-in/);
  await expect(field(page, "email")).toBeVisible();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText(texts().signIn.sessionExpired)).toBeHidden();
});

test("a new doctor only sees the review page", async ({ page }) => {
  const email = await startSignUp(page, "DOCTOR");
  await field(page, "specialtyId").click();
  await page.getByRole("option").first().click();
  await addLicense(page);
  await finishSignUp(page, email);
  await db.user.update({ where: { email }, data: { emailVerified: true } });

  await signIn(page, email);
  await page.waitForURL("/under-review");
  const { underReview } = portalTexts();
  await expect(
    page.getByRole("heading", { name: underReview.title }),
  ).toBeVisible();
  for (const path of Object.values(PORTALS.doctor)) {
    await page.goto(path);
    await page.waitForURL("/under-review");
  }

  await db.user.update({ where: { email }, data: { status: "APPROVED" } });
  await page.goto("/under-review");
  await page.waitForURL("/doctor");
});

test("someone idle is warned, can go on, and is signed out in the end", async ({
  page,
}) => {
  await page.clock.install();
  await signInTo(page, "doctor");
  const t = portalTexts();
  // The page starts counting with this request. Only from here on, so it isn't the one of the page before.
  await page.goto("/doctor", { waitUntil: "commit" });
  await page.waitForResponse("**/api/auth/get-session");

  const warning = page.getByRole("alertdialog", { name: t.idle.title });
  await page.clock.fastForward("28:00");
  await expect(warning).toBeHidden();
  await page.clock.fastForward("01:10");
  await expect(warning).toBeVisible();
  await press(page, t.idle.continue);
  await expect(warning).toBeHidden();

  await page.clock.fastForward("31:00");
  await page.waitForURL("/sign-in?session=expired");
  await expect(page.getByText(texts().signIn.sessionExpired)).toBeVisible();
  const session = await page.request.get("/api/auth/get-session");
  expect(await session.json()).toBeNull();
});

test("the menu opens on a phone", async ({ page }) => {
  await signInTo(page, "patient");
  await page.setViewportSize({ width: 375, height: 812 });
  const t = portalTexts();
  await press(page, t.openMenu);
  await page.getByRole("link", { name: t.patient.family }).click();
  await page.waitForURL(PORTALS.patient.family);
  await expect(page.getByRole("dialog")).toBeHidden();
});

for (const portal of ["doctor", "clinic", "admin"] as const)
  test(`someone in the ${portal} portal turns two-step sign-in on and off`, async ({
    page,
  }) => {
    const { email } = await signInTo(page, portal, false);
    const t = messages().settings.security;
    const { settings } = PORTALS[portal];
    await page.goto(settings);
    const toggle = page.getByRole("switch", { name: t.twoStep.title });
    await expect(toggle).not.toBeChecked();
    await turnOnTwoStep(page);
    await page.waitForURL(settings);
    await expect(toggle).toBeChecked();

    await toggle.click();
    await field(page, "password").fill(PASSWORD);
    await press(page, t.turnOff.confirm);
    await expect(toggle).not.toBeChecked();
    expect(await db.user.findUniqueOrThrow({ where: { email } })).toMatchObject(
      { twoFactorEnabled: false },
    );
  });
