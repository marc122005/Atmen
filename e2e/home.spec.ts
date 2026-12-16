import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };

const DIRECTION: Record<string, string> = { ar: "rtl", en: "ltr" };

test("home page opens in the chosen language", async ({ page }, {
  project,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", project.name);
  await expect(page.locator("html")).toHaveAttribute(
    "dir",
    DIRECTION[project.name]!,
  );
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: (project.name === "ar" ? ar : en).landing.hero.title.replace(
        /<.?em>/g,
        "",
      ),
    }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("a first visit is in Arabic", async ({ browser }) => {
  const visitor = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await visitor.newPage();

  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await visitor.close();
});

test("every link on the home page leads somewhere, also on a phone", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);

  const hrefs = await page
    .locator("a")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(hrefs.length).toBeGreaterThan(20);
  for (const href of new Set(hrefs)) {
    if (href.startsWith("#")) await expect(page.locator(href)).toHaveCount(1);
    else expect((await request.get(href)).status(), href).toBe(200);
  }
});

for (const { path, count } of [
  { path: "/", count: 9 },
  { path: "/sign-in", count: 1 },
  { path: "/sign-up", count: 1 },
]) {
  test(`every photo on ${path} loads`, async ({ page }) => {
    await page.goto(path);

    const images = page.locator("main img");
    await expect(images).toHaveCount(count);
    for (const image of await images.all()) {
      // Photos further down only load once they are near the screen.
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          image.evaluate((element: HTMLImageElement) => element.naturalWidth),
        )
        .toBeGreaterThan(0);
    }
  });
}
