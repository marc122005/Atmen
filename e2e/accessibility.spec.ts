import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { PORTALS } from "../src/lib/portals";
import { endOfHours, minutesAfter, toCairo } from "../src/lib/time";
import {
  askAsDoctor,
  createPatient,
  digits,
  makeDoctor,
  makeOwner,
  press,
  setUpAccounts,
  signIn,
  trackEmail,
} from "./accounts";
import { db } from "./database";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

const WIDTHS = [1280, 375];
/** The smallest side of anything people touch (UI-04). */
const TARGET = 44;

/** Waits until nothing on the page is loading any more. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
}

/**
 * What a finger would miss: a point just inside 44 by 44 pixels around the middle belongs to something
 * else. Links inside a line of text may be smaller, like in WCAG.
 */
const findSmallTargets = (page: Page) =>
  page.evaluate((size) => {
    const reach = size / 2 - 1.5;
    const targets = document.querySelectorAll<HTMLElement>(
      'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="switch"], [role="checkbox"], [role="combobox"], [role="tab"], [role="radio"]',
    );
    const found: string[] = [];
    for (const target of targets) {
      if (target.closest('[aria-hidden="true"], [inert]')) continue;
      if (target.matches(":disabled")) continue;
      target.scrollIntoView({ block: "center", inline: "center" });
      const box = target.getBoundingClientRect();
      // Not on the screen, or only for screen readers.
      if (box.width < 2 || box.height < 2) continue;
      const isInText =
        target.matches("a") &&
        getComputedStyle(target).display === "inline" &&
        target.parentElement!.textContent.trim() !== target.textContent.trim();
      if (isInText) continue;
      // A press on the label counts too, so together they are the target.
      const label = target.closest("label");
      const area = label?.getBoundingClientRect() ?? box;
      const [x, y] = [area.x + area.width / 2, area.y + area.height / 2];
      const isTouched = ([dx, dy]: number[]) => {
        const [px, py] = [x + dx!, y + dy!];
        // At the edge of the screen there is nothing else to touch.
        if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight)
          return true;
        const hit = document.elementFromPoint(px, py);
        return hit !== null && (label ?? target).contains(hit);
      };
      const points = [
        [-reach, 0],
        [reach, 0],
        [0, -reach],
        [0, reach],
      ];
      if (!isTouched([0, 0])) continue;
      if (!points.every(isTouched))
        found.push(
          `${Math.round(box.width)}x${Math.round(box.height)} ${target.outerHTML.slice(0, 160)}`,
        );
    }
    scrollTo(0, 0);
    return found;
  }, TARGET);

/** Goes through the page with Tab and returns everything that looks the same with the focus as without. */
async function findHiddenFocus(page: Page) {
  await page.evaluate(() => {
    scrollTo(0, 0);
    (document.activeElement as HTMLElement | null)?.blur();
  });
  const found: string[] = [];
  for (let step = 0; step < 60; step++) {
    await page.keyboard.press("Tab");
    const result = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return "end";
      if (element.dataset.seen) return "end";
      element.dataset.seen = "yes";
      // Some of them show it on what is around them.
      const around = [element, element.parentElement!];
      const look = () =>
        around
          .map((one) => {
            const { outline, boxShadow, borderColor, backgroundColor } =
              getComputedStyle(one);
            return [outline, boxShadow, borderColor, backgroundColor].join();
          })
          .join("|");
      for (const one of around) one.style.transition = "none";
      const focused = look();
      element.blur();
      const normal = look();
      element.focus({ preventScroll: true });
      return focused === normal ? element.outerHTML.slice(0, 160) : null;
    });
    if (result === "end") break;
    if (result) found.push(result);
  }
  return found;
}

/** A page, or a page and the button that opens a panel on it. */
type Target = string | [path: string, button: string];

/** Everything that can be checked without a person (TEST-07), on a computer and on a phone. */
async function check(page: Page, targets: Target[]) {
  const problems: Record<string, unknown> = {};
  for (const target of targets)
    for (const width of WIDTHS) {
      const [path, name] = typeof target === "string" ? [target] : target;
      await page.setViewportSize({ width, height: 900 });
      await open(page, path);
      const button = name && page.getByRole("button", { name }).first();
      if (button) {
        await button.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
        // A panel that is still sliding in has no colours or places to check yet.
        await page
          .getByRole("dialog")
          .evaluate((panel) =>
            Promise.all(panel.getAnimations().map(({ finished }) => finished)),
          );
      }
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const found = {
        axe: violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ html, failureSummary }) => [
            html.slice(0, 200),
            failureSummary,
          ]),
        })),
        small: await findSmallTargets(page),
        focus: width === WIDTHS[0] ? await findHiddenFocus(page) : [],
        tooWide: await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      };
      if (
        Object.values(found).some((one) =>
          Array.isArray(one) ? one.length : one,
        )
      )
        problems[[path, name, width].join(" ")] = found;
      if (button) {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toBeHidden();
        await expect(button).toBeFocused();
      }
    }
  expect(problems).toEqual({});
}

const pagesOf = (portal: keyof typeof PORTALS) =>
  Object.values(PORTALS[portal]);

/** Someone for the lists, who never signs in. */
async function addPerson(name: string, data: object) {
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  return db.user.create({
    data: {
      name,
      email,
      emailVerified: true,
      role: "PATIENT",
      status: "APPROVED",
      ...data,
    },
    include: { patient: true, doctor: true },
  });
}

async function addRecords(patientId: string, createdById: string) {
  const common = {
    patientId,
    createdById,
    occurredAt: new Date("2026-03-10T10:00:00Z"),
    source: "PATIENT_UPLOAD",
  } as const;
  await db.medicalRecord.create({
    data: { ...common, type: "LAB_REPORT", scope: "LABS", title: "Lipid test" },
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

const soon = () => {
  const startsAt = minutesAfter(new Date(), 3 * 24 * 60);
  return { startsAt, endsAt: minutesAfter(startsAt, 30) };
};

test("the pages for everyone", async ({ page }) => {
  test.setTimeout(180_000);
  await check(page, [
    "/",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/doctors",
    "/privacy",
    "/terms",
    "/control-room",
  ]);
});

test("the patient portal", async ({ page }) => {
  test.setTimeout(300_000);
  const { email, user } = await createPatient(page);
  const patientId = user.patient!.id;
  await addRecords(patientId, user.id);
  await askAsDoctor(patientId, "Huda Nabil");
  const doctor = await addPerson("Omar Sabry", {
    role: "DOCTOR",
    doctor: {
      create: {
        licenseNumber: `E2E-${digits(10)}`,
        verificationStatus: "APPROVED",
      },
    },
  });
  await db.appointment.create({
    data: {
      doctorId: doctor.doctor!.id,
      patientId,
      bookedById: user.id,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status: "CONFIRMED",
      ...soon(),
    },
  });
  await db.familyHistoryEntry.create({
    data: {
      patientId,
      createdById: user.id,
      relationship: "PARENT",
      conditionName: "Diabetes",
    },
  });
  await signIn(page, email);
  await page.waitForURL("/patient");
  await check(page, [
    ...pagesOf("patient"),
    "/patient/visits",
    ["/patient/medical-history", messages().records.add],
    [
      "/patient/medical-history",
      messages().records.openOne.replace("{title}", "Lipid test"),
    ],
    ["/patient/family", messages().family.add],
    `/doctors/${doctor.doctor!.id}`,
  ]);
});

test("the doctor portal", async ({ page }) => {
  test.setTimeout(300_000);
  const { doctorId } = await makeDoctor(page);
  const person = await addPerson("Salma Hassan", {});
  const patient = await db.patient.create({
    data: {
      userId: person.id,
      createdById: person.id,
      mrn: `E2E-${randomUUID()}`,
      fullName: "Salma Hassan",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
    },
  });
  await addRecords(patient.id, person.id);
  const visit = {
    doctorId,
    patientId: patient.id,
    bookedById: person.id,
    visitType: "TELEHEALTH",
    source: "PATIENT_APP",
  } as const;
  await db.appointment.create({
    data: { ...visit, status: "REQUESTED", urgency: "URGENT", ...soon() },
  });
  const endsAt = endOfHours(toCairo(new Date()).date, "24:00");
  await db.appointment.create({
    data: {
      ...visit,
      status: "CONFIRMED",
      startsAt: minutesAfter(endsAt, -5),
      endsAt,
    },
  });
  await db.consent.create({
    data: {
      patientId: patient.id,
      granteeType: "DOCTOR",
      granteeDoctorId: doctorId,
      requestedById: person.id,
      status: "ACTIVE",
      scopes: ["LABS", "ALLERGIES"],
      startsAt: new Date(),
      expiresAt: minutesAfter(new Date(), 7 * 24 * 60),
    },
  });
  await check(page, [
    ...pagesOf("doctor").filter(
      (path) => path !== PORTALS.doctor.patientRecord,
    ),
    `${PORTALS.doctor.patientRecord}/${patient.id}`,
    ["/doctor/patients", messages().patients.request],
  ]);
});

test("the clinic portal", async ({ page }) => {
  test.setTimeout(300_000);
  const clinic = await makeOwner(page);
  const branch = await db.clinicBranch.findFirstOrThrow({
    where: { clinicId: clinic.id, isMain: true },
  });
  const { doctor } = await addPerson("Huda Nabil", {
    role: "DOCTOR",
    doctor: {
      create: {
        licenseNumber: `E2E-${digits(10)}`,
        verificationStatus: "APPROVED",
      },
    },
    clinicMemberships: {
      create: {
        clinicId: clinic.id,
        memberRole: "DOCTOR",
        status: "ACTIVE",
        defaultBranchId: branch.id,
      },
    },
  });
  const common = { clinicId: clinic.id, createdById: clinic.ownerUserId };
  const { id: clinicPatientId } = await db.clinicPatient.create({
    data: { ...common, fullName: "Salma Hassan" },
  });
  const endsAt = endOfHours(toCairo(new Date()).date, "24:00");
  await db.appointment.create({
    data: {
      doctorId: doctor!.id,
      clinicPatientId,
      clinicId: clinic.id,
      branchId: branch.id,
      bookedById: clinic.ownerUserId,
      visitType: "IN_CLINIC",
      status: "CONFIRMED",
      source: "CLINIC_DESK",
      startsAt: minutesAfter(endsAt, -5),
      endsAt,
    },
  });
  await db.appointment.create({
    data: {
      doctorId: doctor!.id,
      clinicPatientId,
      clinicId: clinic.id,
      branchId: branch.id,
      bookedById: clinic.ownerUserId,
      visitType: "IN_CLINIC",
      status: "REQUESTED",
      source: "PATIENT_APP",
      ...soon(),
    },
  });
  await db.clinicTask.create({
    data: { ...common, title: "Call the lab" },
  });
  // Chooses the clinic for the session.
  await page.goto("/clinic");
  await check(page, [
    ...pagesOf("clinic"),
    ["/clinic/calendar", messages().clinicCalendar.new],
    "/clinic/requests",
    ["/clinic/requests", messages().requests.decline.open],
    ["/clinic/finance", messages().clinicFinance.new],
    ["/clinic/tasks", messages().clinicTasks.new],
  ]);
});

test("the admin console", async ({ page }) => {
  test.setTimeout(300_000);
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await db.user.update({
    where: { email },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });
  await check(page, [
    ...pagesOf("admin"),
    // Every account can be opened, also the admin's own.
    ["/admin/users", "Test Person"],
  ]);
});

test("a dialog keeps the keyboard inside, and gives it back", async ({
  page,
}) => {
  const { email } = await createPatient(page);
  await signIn(page, email);
  await page.waitForURL("/patient");
  await open(page, "/patient/settings");
  const t = messages().settings.privacy.close;
  await press(page, t.start);
  const dialog = page.getByRole("alertdialog", { name: t.ask });
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 8; step++) {
    await page.keyboard.press("Tab");
    await expect(dialog.locator(":focus")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: t.start, exact: true }),
  ).toBeFocused();
});
