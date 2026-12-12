import "server-only";

import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";

import { env } from "~/env";
import { DEFAULT_LOCALE, LOCALES } from "~/i18n/config";
import { db } from "~/server/db";
import { AccountStatus, UserRole } from "../../generated/prisma/enums";

/**
 * Connects Better Auth to our tables. Only the storage is set up here: there is no way to
 * sign up or in yet, and no route serves it. That comes in task 2.1.
 */
export const auth = betterAuth({
  appName: "Atmen",
  secret: env.BETTER_AUTH_SECRET,
  telemetry: { enabled: false },
  database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
  advanced: {
    // Prisma creates the ids, so they are uuid v7 like everywhere else (DATA-02).
    database: { generateId: false },
  },
  user: {
    // `input: false` keeps these out of sign-up and profile requests: only the server sets them.
    additionalFields: {
      // No default, so creating a user without choosing a role fails.
      role: { type: Object.values(UserRole), required: true, input: false },
      status: {
        type: Object.values(AccountStatus),
        defaultValue: AccountStatus.PENDING,
        input: false,
      },
      locale: {
        type: [...LOCALES],
        defaultValue: DEFAULT_LOCALE,
        input: false,
      },
      phoneEnc: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
      phoneHash: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
      lastLoginAt: { type: "date", required: false, input: false },
    },
  },
  session: {
    additionalFields: {
      activeClinicId: { type: "string", required: false, input: false },
    },
  },
  plugins: [twoFactor(), passkey()],
});
