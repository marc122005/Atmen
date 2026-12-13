import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const validEnv = {
  DATABASE_URL:
    "postgresql://postgres.pooler-dev:postgres@127.0.0.1:54329/postgres?pgbouncer=true",
  DIRECT_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  BETTER_AUTH_SECRET: "a-test-secret-of-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:3000",
  RESEND_API_KEY: "test-key",
  EMAIL_FROM: "Atmen <no-reply@example.test>",
  UPSTASH_REDIS_REST_URL: "http://localhost:8079",
  UPSTASH_REDIS_REST_TOKEN: "test-token",
  ENCRYPTION_KEY_V1: Buffer.alloc(32, 1).toString("base64"),
  HMAC_KEY: Buffer.alloc(32, 2).toString("base64"),
  CRON_SECRET: "a-test-cron-secret-of-at-least-32-characters",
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

  it("rejects an encryption key of the wrong size", async () => {
    vi.stubEnv("ENCRYPTION_KEY_V1", Buffer.alloc(16).toString("base64"));

    await expect(loadEnv()).rejects.toThrow("ENCRYPTION_KEY_V1");
  });

  it("rejects a database URL that is not Postgres", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://root@127.0.0.1:3306/atmen");

    await expect(loadEnv()).rejects.toThrow("DATABASE_URL");
  });
});
