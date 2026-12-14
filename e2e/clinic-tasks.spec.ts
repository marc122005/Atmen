import { expect, test } from "@playwright/test";

import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { makeOwner, press, setUpAccounts } from "./accounts";

setUpAccounts();

const messages = () => (test.info().project.name === "ar" ? ar : en);

test("a dragged task stays in its new column", async ({ page }) => {
  test.slow();
  const t = messages().clinicTasks;
  await makeOwner(page);
  await page.goto("/clinic/tasks");
  const column = (status: keyof typeof t.status) =>
    page.getByRole("region", { name: t.status[status], exact: true });

  await press(page, t.new);
  await press(page, t.save);
  await expect(page.getByText(t.nameError)).toBeVisible();
  await page.getByLabel(t.name, { exact: true }).fill("Order ECG paper");
  await press(page, t.save);
  const card = page.getByRole("button", { name: /Order ECG paper/ });
  await expect(
    column("TODO").getByRole("button", { name: /Order ECG paper/ }),
  ).toBeVisible();

  const saved = page.waitForResponse((response) =>
    response.url().includes("clinicTask.move"),
  );
  await card.dragTo(column("IN_PROGRESS"));
  const moved = column("IN_PROGRESS").getByRole("button", {
    name: /Order ECG paper/,
  });
  await expect(moved).toBeVisible();
  await saved;
  await page.reload();
  await expect(moved).toBeVisible();

  // Without dragging, such as on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  await moved.click();
  await page.getByRole("combobox", { name: t.column }).click();
  await page.getByRole("option", { name: t.status.DONE }).click();
  await press(page, t.save);
  await expect(
    column("DONE").getByRole("button", { name: /Order ECG paper/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
