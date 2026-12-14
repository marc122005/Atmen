import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Also validates the environment before dev and build (ENV-01).
import { env } from "./src/env";
import { getSecurityHeaders } from "./src/lib/security-headers";

const config: NextConfig = {
  // CLAUDE.md is the only source of AI instructions here, so `next dev` must not write AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: () => [
    {
      source: "/:path*",
      headers: getSecurityHeaders({
        storageUrl: env.SUPABASE_URL,
        sentryDsn: env.NEXT_PUBLIC_SENTRY_DSN,
        isDevelopment: env.NODE_ENV === "development",
      }),
    },
  ],
  // The PDFs draw QR codes with it, so it needs the same React as @react-pdf/renderer.
  serverExternalPackages: ["qrcode.react"],
  // Read from disk while making a PDF, so Next.js can't see by itself that they are needed.
  outputFileTracingIncludes: {
    "/api/trpc/\\[trpc\\]": [
      "./node_modules/@fontsource/tajawal/files/tajawal-{arabic,latin}-{400,700}-normal.woff",
    ],
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withSentryConfig(withNextIntl(config), {
  telemetry: false,
  // Uploading source maps needs a Sentry token, so it is set up with the deployment.
  sourcemaps: { disable: true },
  silent: true,
});
