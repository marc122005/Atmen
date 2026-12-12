import "server-only";

import { passkey } from "@better-auth/passkey";
import * as Sentry from "@sentry/nextjs";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { after } from "next/server";
import { z } from "zod";

import { env } from "~/env";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES } from "~/i18n/config";
import { SESSION_IDLE_SECONDS } from "~/lib/constants";
import {
  type AccountType,
  accountTypeSchema,
  MIN_PASSWORD_LENGTH,
} from "~/schemas/auth";
import { localeSchema } from "~/schemas/locale";
import { db } from "~/server/db";
import { sendEmail } from "~/server/lib/email";
import { logger } from "~/server/lib/logger";
import { rateLimitPlugin } from "~/server/lib/rate-limit-plugin";
import { getSessionExpiry } from "~/server/lib/session-expiry";
import { signInPlugin } from "~/server/lib/sign-in-plugin";
import { AccountStatus, UserRole } from "../../generated/prisma/enums";

const SIGN_UP_PATH = "/sign-up/email";

const ROLE_OF = {
  PATIENT: "PATIENT",
  DOCTOR: "DOCTOR",
  CLINIC: "CLINIC_OWNER",
} as const satisfies Record<AccountType, UserRole>;

const roleSchema = z.enum(UserRole);

/** How old a patient's session gets before using it extends it. Shorter sessions are extended every time. */
const SESSION_UPDATE_SECONDS = 60 * 60;

/** Sign-up, sign-in and sessions (AUTH-01). Served by app/api/auth/[...all]. */
export const auth = betterAuth({
  appName: "Atmen",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  telemetry: { enabled: false },
  logger: {
    // Its lower levels put email addresses in the text (PRIV-04).
    level: "error",
    log: (_level, message, ...details: unknown[]) => {
      const err = details.find((detail) => detail instanceof Error);
      logger.error({ err }, message);
      Sentry.captureException(err ?? new Error(message));
    },
  },
  database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
  advanced: {
    // Prisma creates the ids, so they are uuid v7 like everywhere else (DATA-02).
    database: { generateId: false },
    // Requests from other sites are refused. Said out loud because Better Auth skips this in tests.
    disableOriginCheck: false,
    // Emails go out after the answer. Otherwise a slower answer would show that an email has an account.
    backgroundTasks: { handler: (task) => after(task) },
  },
  rateLimit: {
    // rateLimitPlugin does these. Better Auth's own limit is 3 in 10 seconds per IP address, which people
    // signing in together in one clinic would reach. It stays on for everything else.
    customRules: {
      "/sign-in/*": false,
      "/sign-up/*": false,
      "/request-password-reset": false,
      "/send-verification-email": false,
      "/two-factor/verify-*": false,
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: ({ user, url }) =>
      sendEmail({
        to: user.email,
        locale: getLocale(user),
        template: "resetPassword",
        link: url,
      }),
  },
  emailVerification: {
    sendOnSignUp: true,
    // Signing in fails with the usual message until then, so this is how people find out what is missing.
    sendOnSignIn: true,
    sendVerificationEmail: ({ user, url }) =>
      sendEmail({
        to: user.email,
        locale: getLocale(user),
        template: "verifyEmail",
        link: url,
      }),
  },
  user: {
    // `input: false` keeps these out of sign-up and profile requests: only the server sets them.
    additionalFields: {
      // Better Auth needs a default for sign-up. The hook below always replaces it.
      role: {
        type: Object.values(UserRole),
        required: true,
        defaultValue: UserRole.PATIENT,
        input: false,
      },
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
    // The longest one. The hooks below shorten it for each role (AUTH-05).
    expiresIn: SESSION_IDLE_SECONDS.PATIENT,
    updateAge: SESSION_UPDATE_SECONDS,
    additionalFields: {
      activeClinicId: { type: "string", required: false, input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          if (ctx?.path !== SIGN_UP_PATH) {
            if (!user.role) throw new Error("A new user needs a role");
            return;
          }
          // Only these three can be chosen, so nobody can sign up as an admin (AUTH-02).
          const type = accountTypeSchema.parse(
            (ctx.body as { accountType: unknown }).accountType,
          );
          return {
            data: {
              role: ROLE_OF[type],
              // Doctors and clinics wait until an admin has checked their license (AUTH-03).
              status: type === "PATIENT" ? "APPROVED" : "PENDING",
              locale: localeSchema
                .catch(DEFAULT_LOCALE)
                .parse(ctx.getCookie(LOCALE_COOKIE)),
            },
          };
        },
      },
    },
    session: {
      create: {
        before: async ({ userId }) => {
          const user = await db.user.findUnique({
            where: { id: userId },
            select: { role: true, status: true },
          });
          // No session, so signing in fails like with a wrong password.
          if (!user || user.status === "SUSPENDED") return false;
          return { data: { expiresAt: getSessionExpiry(user.role) } };
        },
      },
      update: {
        before: async ({ expiresAt }, ctx) => {
          if (!expiresAt) return;
          // The shortest limit if the role is somehow unknown.
          const role = roleSchema
            .catch("ADMIN")
            .parse(ctx?.context.session?.user.role);
          return { data: { expiresAt: getSessionExpiry(role) } };
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const body = ctx.body as Record<string, unknown> | undefined;
      if (
        ctx.path === SIGN_UP_PATH &&
        !accountTypeSchema.safeParse(body?.accountType).success
      )
        throw new APIError("BAD_REQUEST", {
          code: "INVALID_ACCOUNT_TYPE",
          message: "Choose PATIENT, DOCTOR or CLINIC",
        });
      // Always, whatever the request says (AUTH-10).
      if (ctx.path === "/change-password")
        return { context: { body: { ...body, revokeOtherSessions: true } } };
    }),
    after: createAuthMiddleware(async (ctx) => {
      // The normal answer holds the new user, which looks different when the email was already used.
      if (ctx.path === SIGN_UP_PATH && !isAPIError(ctx.context.returned))
        return ctx.json({ token: null, user: null });

      // Better Auth never extends a session without "keep me signed in", so a doctor would be signed out
      // in the middle of work. The cookie still ends when the browser closes.
      if (ctx.path === "/get-session" && !ctx.query?.disableRefresh) {
        const { dontRememberToken } = ctx.context.authCookies;
        const { session } = ctx.context;
        const isShort = await ctx.getSignedCookie(
          dontRememberToken.name,
          ctx.context.secret,
        );
        if (session && isShort)
          await ctx.context.internalAdapter.updateSession(
            session.session.token,
            { expiresAt: new Date() },
          );
      }
    }),
  },
  // signInPlugin must stay after twoFactor.
  plugins: [
    twoFactor({ issuer: "Atmen" }),
    passkey(),
    signInPlugin(),
    rateLimitPlugin(),
  ],
});

function getLocale(user: object) {
  return localeSchema
    .catch(DEFAULT_LOCALE)
    .parse("locale" in user ? user.locale : undefined);
}
