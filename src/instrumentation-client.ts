// First, because it has to run before the first schema is made.
import "~/lib/zod-without-eval";

import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";
import { sentryOptions } from "~/lib/sentry-options";

Sentry.init({ ...sentryOptions, dsn: env.NEXT_PUBLIC_SENTRY_DSN });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
