import { beforeEach, describe, expect, it, vi } from "vitest";

import vercel from "../../../../../vercel.json";

const { SECRET, captureException, expire } = vi.hoisted(() => ({
  SECRET: "a-test-cron-secret-of-at-least-32-characters",
  captureException: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("~/env", () => ({ env: { CRON_SECRET: SECRET } }));
vi.mock("@sentry/nextjs", () => ({ captureException }));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("~/server/jobs/jobs", () => {
  const JOBS = {
    "expire-consents": expire,
    "appointment-reminders": vi.fn(),
    "consents-ending-soon": vi.fn(),
    "audit-partition": vi.fn(),
  };
  return { JOBS, isJobName: (name: string) => Object.hasOwn(JOBS, name) };
});

import { GET } from "./route";

const call = async (job: string, authorization?: string) => {
  const headers = new Headers(
    authorization === undefined ? {} : { authorization },
  );
  const request = new Request(`http://localhost/api/cron/${job}`, { headers });
  return (await GET(request, { params: Promise.resolve({ job }) })).status;
};
const asScheduler = (job: string) => call(job, `Bearer ${SECRET}`);

describe("GET /api/cron/[job]", () => {
  beforeEach(() => void vi.resetAllMocks());

  it.each([undefined, "", "Bearer ", SECRET, `Bearer ${SECRET}x`])(
    "refuses %s, and starts nothing (JOB-02)",
    async (authorization) => {
      expect(await call("expire-consents", authorization)).toBe(401);
      expect(await call("unknown", authorization)).toBe(401);
      expect(expire).not.toHaveBeenCalled();
    },
  );

  it.each(vercel.crons)("runs $path, which is scheduled", async ({ path }) => {
    expect(await asScheduler(path.replace("/api/cron/", ""))).toBe(204);
  });

  it("doesn't know other jobs", async () => {
    expect(await asScheduler("unknown")).toBe(404);
    expect(await asScheduler("toString")).toBe(404);
  });

  it("tries again after a failure, without an alert (JOB-07)", async () => {
    expire.mockRejectedValueOnce(new Error("down"));
    expect(await asScheduler("expire-consents")).toBe(204);
    expect(expire).toHaveBeenCalledTimes(2);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("sends one alert after the last try", async () => {
    expire.mockRejectedValue(new Error("down"));
    expect(await asScheduler("expire-consents")).toBe(500);
    expect(expire).toHaveBeenCalledTimes(4);
    expect(captureException).toHaveBeenCalledOnce();
  });
});
