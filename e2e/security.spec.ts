import { expect, test } from "@playwright/test";

/** What the browser refused because of the Content-Security-Policy. */
type Refused = { refused?: string[] };

test("pages send the security headers, and nothing on them is refused", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const store = window as Refused;
    store.refused = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      store.refused!.push(`${event.violatedDirective} ${event.blockedURI}`),
    );
  });
  for (const path of ["/", "/sign-in", "/sign-up", "/doctors", "/privacy"]) {
    const response = await page.goto(path);
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("same-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => (window as Refused).refused)).toEqual([]);
  }
  // A script from somewhere else doesn't run.
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.src = "https://evil.example.test/steal.js";
    document.body.append(script);
  });
  await expect
    .poll(() => page.evaluate(() => (window as Refused).refused))
    .toEqual(["script-src-elem https://evil.example.test/steal.js"]);
});

test("the API sends them too", async ({ request }) => {
  const headers = (await request.get("/api/health")).headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
});
