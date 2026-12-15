import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getIP,
  getSessionFromCtx,
  isAPIError,
} from "better-auth/api";
import { createTranslator } from "next-intl";

import { DEFAULT_LOCALE, LOCALE_COOKIE } from "~/i18n/config";
import { localeSchema } from "~/schemas/locale";
import {
  giveBackAttempt,
  takeAttempt,
  WINDOW_MINUTES,
} from "~/server/lib/ratelimit";
import {
  getPendingSignIn,
  isWrongAccountType,
} from "~/server/lib/sign-in-plugin";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

const CODE_PREFIX = "/two-factor/verify-";
const ACTION_OF = {
  "/sign-in/email": "sign-in",
  "/passkey/verify-authentication": "sign-in",
  "/sign-up/email": "sign-up",
  "/request-password-reset": "password-reset",
  "/reset-password": "password-reset",
  // Also sends an email to any address someone types.
  "/send-verification-email": "sign-up",
} as const;

const getAction = (path = "") => {
  if (path.startsWith(CODE_PREFIX)) return "code";
  return path in ACTION_OF ? ACTION_OF[path as keyof typeof ACTION_OF] : null;
};

/** The email that was typed, and the IP address. */
function getSender(ctx: Context) {
  const { email } = (ctx.body ?? {}) as { email?: unknown };
  return [
    typeof email === "string" ? email.trim().toLowerCase() : null,
    ctx.headers ? getIP(ctx.headers, ctx.context.options) : null,
  ];
}

/** Whose code is being tried. No IP address: people in one clinic share it, and all of them need codes. */
async function getCodeOwner(ctx: Context) {
  const pendingSignIn = await getPendingSignIn(ctx);
  const pending =
    pendingSignIn &&
    (await ctx.context.internalAdapter.findVerificationValue(pendingSignIn));
  if (pending) return [pending.value];
  const session = await getSessionFromCtx(ctx, { disableRefresh: true });
  return [session?.user.id ?? null];
}

function tooManyAttempts(ctx: Context) {
  const locale = localeSchema
    .catch(DEFAULT_LOCALE)
    .parse(ctx.getCookie(LOCALE_COOKIE));
  const t = createTranslator({
    locale,
    messages: { ar, en }[locale],
    namespace: "errors",
  });
  return new APIError(
    "TOO_MANY_REQUESTS",
    {
      code: "TOO_MANY_ATTEMPTS",
      message: t("tooManyAttempts", { minutes: WINDOW_MINUTES }),
    },
    { "Retry-After": String(WINDOW_MINUTES * 60) },
  );
}

/** Limits guessing passwords and codes, and sending emails (AUTH-07). */
export const rateLimitPlugin = () =>
  ({
    id: "atmen-rate-limit",
    hooks: {
      before: [
        {
          matcher: ({ path }) => getAction(path) !== null,
          handler: createAuthMiddleware(async (ctx) => {
            const action = getAction(ctx.path);
            if (!action) return;
            const subjects =
              action === "code" ? await getCodeOwner(ctx) : getSender(ctx);
            if (!(await takeAttempt(action, subjects)))
              throw tooManyAttempts(ctx);
          }),
        },
      ],
      after: [
        {
          // A correct sign-in doesn't count. Otherwise a clinic, where everyone shares one IP address,
          // would be locked out after five people signed in. Nor does choosing the wrong account type: the
          // password was right, so it wasn't a guess.
          matcher: ({ path }) => getAction(path) === "sign-in",
          handler: createAuthMiddleware(async (ctx) => {
            const { returned } = ctx.context;
            if (!isAPIError(returned) || isWrongAccountType(returned))
              await giveBackAttempt("sign-in", getSender(ctx));
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
