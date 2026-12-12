import { expect, test } from "@playwright/test";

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
    page.getByRole("heading", { name: "Atmen | أطمن" }),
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
