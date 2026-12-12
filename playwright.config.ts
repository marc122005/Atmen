import { defineConfig, devices } from "@playwright/test";

import { LOCALE_COOKIE } from "./src/i18n/config";

const BASE_URL = "http://localhost:3000";
const isCI = Boolean(process.env.CI);

const localeCookie = (locale: "ar" | "en") => ({
  name: LOCALE_COOKIE,
  value: locale,
  domain: "localhost",
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: false,
  sameSite: "Lax" as const,
});

/** Every flow runs once in Arabic and once in English (TEST-05). */
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: (["ar", "en"] as const).map((locale) => ({
    name: locale,
    use: { storageState: { cookies: [localeCookie(locale)], origins: [] } },
  })),
  webServer: {
    // CI tests the production build. Locally a running `pnpm dev` is reused.
    command: isCI ? "pnpm start" : "pnpm dev",
    url: BASE_URL,
    reuseExistingServer: !isCI,
  },
});
