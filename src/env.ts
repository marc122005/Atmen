import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });

const KEY_BYTES = 32;
const encryptionKey = z
  .base64()
  .refine(
    (key) => Buffer.from(key, "base64").length === KEY_BYTES,
    `Expected ${KEY_BYTES} random bytes as base64`,
  );

/**
 * Every environment variable is declared here and validated when Next.js starts or builds (ENV-01).
 * There is no skip flag on purpose: a missing variable must always fail the build.
 * Secrets belong in `server`; the types reject a NEXT_PUBLIC_ prefix there (ENV-02).
 */
export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    /** Transaction pooler, used by the app. */
    DATABASE_URL: postgresUrl,
    /** Session pooler or direct connection, used by Prisma Migrate only. */
    DIRECT_URL: postgresUrl,
    /** Signs session cookies and encrypts 2FA secrets. Changing it signs everyone out. */
    BETTER_AUTH_SECRET: z.string().min(32),
    /** Where the app is served. Links in emails start with it, never with what a request claims. */
    BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
    RESEND_API_KEY: z.string().min(1),
    /** Such as `Atmen <no-reply@example.com>`. Resend only sends from a domain verified there. */
    EMAIL_FROM: z.string().includes("@"),
    /** Used instead of EMAIL_FROM. Setting it also turns Gmail off: it means that there is a domain now. */
    RESEND_FROM_EMAIL: z.string().includes("@").optional(),
    /** Sends from a Gmail account until there is a domain. Needs both. */
    GMAIL_SMTP_USER: z.email().optional(),
    /** 16 letters from myaccount.google.com/apppasswords. Google shows them with spaces. */
    GMAIL_SMTP_APP_PASSWORD: z
      .string()
      .transform((password) => password.replace(/\s/g, ""))
      .pipe(z.string().length(16))
      .optional(),
    /** Redis: counts attempts and remembers finished requests. Only used in production. */
    UPSTASH_REDIS_REST_URL: z.url({ protocol: /^https?$/ }),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
    /** Encrypts sensitive fields (src/server/lib/encryption.ts). Without it that data is lost (ENV-04). */
    ENCRYPTION_KEY_V1: encryptionKey,
    /** Makes encrypted fields searchable. Changing it breaks every search and unique check. */
    HMAC_KEY: encryptionKey,
    /** What the scheduler sends to start a job (JOB-02). */
    CRON_SECRET: z.string().min(32),
    /** For the admin overview only (OPS-03). Without them it says that nothing is connected. */
    UPTIMEROBOT_API_KEY: z.string().min(1).optional(),
    UPTIMEROBOT_MONITOR_ID: z.string().regex(/^\d+$/).optional(),
    SENTRY_API_TOKEN: z.string().min(1).optional(),
    SENTRY_ORG: z
      .string()
      .regex(/^[\w-]+$/)
      .optional(),
    SENTRY_PROJECT_ID: z.string().regex(/^\d+$/).optional(),
    SUPABASE_URL: z.url({ protocol: /^https?$/ }),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  },
  client: {
    /** Public by design: it can only send errors, not read them. Without it Sentry is off. */
    NEXT_PUBLIC_SENTRY_DSN: z.url({ protocol: /^https?$/ }).optional(),
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  },
  emptyStringAsUndefined: true,
  onValidationError: (issues) => {
    const details = issues
      .map(({ path = [], message }) => {
        const name = path
          .map((part) => String(typeof part === "object" ? part.key : part))
          .join(".");
        return `  - ${name}: ${message}`;
      })
      .join("\n");
    throw new Error(
      `Invalid environment variables (see .env.example):\n${details}`,
    );
  },
});
