import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const validEnv = {
  DATABASE_URL:
    "postgresql://postgres.pooler-dev:postgres@127.0.0.1:54329/postgres?pgbouncer=true",
  DIRECT_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  BETTER_AUTH_SECRET: "a-test-secret-of-at-least-32-characters",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: "test-key",
};

const loadEnv = async () => (await import("~/env")).env;

describe("env", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [name, value] of Object.entries(validEnv)) {
      vi.stubEnv(name, value);
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("loads when every variable is valid", async () => {
    await expect(loadEnv()).resolves.toMatchObject(validEnv);
  });

  it.each(Object.keys(validEnv))(
    "fails and names the variable when %s is missing",
    async (name) => {
      vi.stubEnv(name, undefined);

      await expect(loadEnv()).rejects.toThrow(name);
    },
  );

  it("treats an empty value as missing", async () => {
    vi.stubEnv("DIRECT_URL", "");

    await expect(loadEnv()).rejects.toThrow("DIRECT_URL");
  });

  it("rejects a sign-in secret that is too short to be safe", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "short");

    await expect(loadEnv()).rejects.toThrow("BETTER_AUTH_SECRET");
  });

  it("rejects a database URL that is not Postgres", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://root@127.0.0.1:3306/atmen");

    await expect(loadEnv()).rejects.toThrow("DATABASE_URL");
  });
});
