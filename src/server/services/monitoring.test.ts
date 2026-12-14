import { beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock("~/env", () => ({ env }));
vi.mock("~/server/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import { getErrorCount, getUptime } from "~/server/services/monitoring";

const fetchMock = vi.fn<typeof fetch>();
const asUrl = (input: Parameters<typeof fetch>[0] | undefined) =>
  new URL(input instanceof Request ? input.url : String(input));

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

it("says nothing about a service that isn't set up", async () => {
  expect(await getUptime()).toBeNull();
  expect(await getErrorCount()).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("reads the uptime and speed of the last month", async () => {
  Object.assign(env, {
    UPTIMEROBOT_API_KEY: "key",
    UPTIMEROBOT_MONITOR_ID: "7",
  });
  fetchMock.mockImplementation((input) =>
    Promise.resolve(
      Response.json(
        asUrl(input).pathname.endsWith("/uptime")
          ? { uptime: 99.98 }
          : { summary: { min: 1, max: 900, avg: 180.4 } },
      ),
    ),
  );
  expect(await getUptime()).toEqual({ percentage: 99.98, averageMs: 180 });
  // The key is never in the address.
  for (const [input] of fetchMock.mock.calls)
    expect(asUrl(input).href).not.toContain("key");
});

it("adds up the errors of a day", async () => {
  Object.assign(env, { SENTRY_API_TOKEN: "token", SENTRY_ORG: "atmen" });
  fetchMock.mockResolvedValue(
    Response.json({
      groups: [
        { by: { outcome: "accepted" }, totals: { "sum(quantity)": 12 } },
      ],
    }),
  );
  expect(await getErrorCount()).toBe(12);
  expect(asUrl(fetchMock.mock.calls[0]?.[0]).pathname).toBe(
    "/api/0/organizations/atmen/stats_v2/",
  );
});

it("says so when a service doesn't answer", async () => {
  Object.assign(env, { SENTRY_API_TOKEN: "token", SENTRY_ORG: "atmen" });
  fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
  expect(await getErrorCount()).toBe("failed");
  fetchMock.mockRejectedValue(new Error("offline"));
  expect(await getErrorCount()).toBe("failed");
});
