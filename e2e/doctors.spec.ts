import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { digits, press, setUpAccounts, trackEmail } from "./accounts";
import { db } from "./database";

setUpAccounts();

const isArabic = () => test.info().project.name === "ar";
const messages = () => (isArabic() ? ar : en);

/** A doctor, without the clicks to get one. */
async function createDoctor(
  name: string,
  data: { isApproved: boolean; fee: number },
) {
  const email = `e2e-${randomUUID()}@example.test`;
  trackEmail(email);
  const specialty = await db.specialty.findUniqueOrThrow({
    where: { slug: "dentistry" },
  });
  const status = data.isApproved ? "APPROVED" : "PENDING";
  return db.doctor.create({
    data: {
      licenseNumber: `E2E-${digits(10)}`,
      verificationStatus: status,
      feeInClinicPiasters: data.fee,
      bioEn: "Gentle with children",
      user: {
        create: { name, email, emailVerified: true, role: "DOCTOR", status },
      },
      feeTelehealthPiasters: data.fee,
      // Every evening, by video.
      availabilityRules: {
        create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          visitType: "TELEHEALTH" as const,
          startTime: new Date("1970-01-01T17:00:00Z"),
          endTime: new Date("1970-01-01T21:00:00Z"),
          slotMinutes: 60,
          validFrom: new Date("2026-01-01"),
        })),
      },
      specialties: { create: { specialtyId: specialty.id, isPrimary: true } },
    },
  });
}

test("anyone can find an approved doctor and see their profile", async ({
  page,
}) => {
  const t = messages().directory;
  // A family name of its own, as other tests make doctors too.
  const family = `Zz${digits(8)}`;
  const cheap = await createDoctor(`Cheap ${family}`, {
    isApproved: true,
    fee: 20_000,
  });
  await createDoctor(`Costly ${family}`, { isApproved: true, fee: 90_000 });
  const hidden = await createDoctor(`Hidden ${family}`, {
    isApproved: false,
    fee: 20_000,
  });

  await page.goto("/doctors");
  const list = page.getByRole("list", { name: t.list });
  const name = page.getByLabel(t.filters.name, { exact: true });
  await name.fill(family);
  await press(page, t.filters.search);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  // What someone looks for isn't in the address (PRIV-05).
  expect(page.url()).not.toContain(family);

  const maxFee = page.getByLabel(t.filters.maxFee, { exact: true });
  await page.getByLabel(t.filters.minFee, { exact: true }).fill("600");
  await maxFee.fill("500");
  await press(page, t.filters.search);
  await expect(page.getByText(t.filters.maxFeeError)).toBeVisible();
  await page.getByLabel(t.filters.minFee, { exact: true }).fill("");
  await press(page, t.filters.search);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText(t.verified, { exact: true })).toBeVisible();

  await list.getByRole("link").click();
  await page.waitForURL(`/doctors/${cheap.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: `Cheap ${family}` }),
  ).toBeVisible();
  await expect(page.getByText("Gentle with children")).toBeVisible();
  // 5 PM in Cairo, summer and winter.
  const times = page.getByRole("region", { name: t.times.title });
  await expect(
    times.getByText(isArabic() ? "5:00 م" : "5:00 PM").last(),
  ).toBeVisible();

  // The search is still there after coming back.
  await page.getByRole("link", { name: t.profile.back }).click();
  await expect(name).toHaveValue(family);
  await expect(list.getByRole("listitem")).toHaveCount(1);

  // Not for a doctor whose license isn't checked yet.
  const response = await page.goto(`/doctors/${hidden.id}`);
  expect(response?.status()).toBe(404);
});

test("says so when no doctor matches", async ({ page }) => {
  const t = messages().directory;
  await page.goto("/doctors");
  const name = page.getByLabel(t.filters.name, { exact: true });
  await name.fill(`Nobody ${digits(12)}`);
  await press(page, t.filters.search);
  await expect(page.getByText(t.empty.title)).toBeVisible();
  await press(page, t.empty.clear);
  await expect(name).toHaveValue("");
});
