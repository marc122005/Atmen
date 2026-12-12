import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";
import { sentryOptions } from "~/lib/sentry-options";

/** Next.js calls this once when the server starts. */
export async function register() {
  Sentry.init({ ...sentryOptions, dsn: env.NEXT_PUBLIC_SENTRY_DSN });

  // Development keeps the full messages: it has no real patient data (PRIV-08).
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "production"
  ) {
    const { guardConsole } = await import("~/server/lib/console-guard");
    guardConsole();
  }
}

/** Errors in pages, route handlers and server actions. */
export const onRequestError = Sentry.captureRequestError;
