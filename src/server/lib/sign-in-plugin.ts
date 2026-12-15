import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getIP,
  isAPIError,
} from "better-auth/api";

import { ACCOUNT_TYPE_HEADER } from "~/lib/constants";
import { db } from "~/server/db";
import type { SignInType } from "~/schemas/auth";
import { writeAudit } from "~/server/lib/audit";
import type { UserRole } from "../../../generated/prisma/enums";

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

const FIRST_STEP_PATHS = ["/sign-in/email", "/passkey/verify-authentication"];
const SECOND_STEP_PREFIX = "/two-factor/verify-";

const FAILED_CODE = "SIGN_IN_FAILED";
const MISMATCH_CODE = "ACCOUNT_TYPE_MISMATCH";

/** What each role has to choose on the sign-in page. Staff use the clinic's. */
export const SIGN_IN_TYPE_OF = {
  PATIENT: "PATIENT",
  DOCTOR: "DOCTOR",
  CLINIC_OWNER: "CLINIC",
  CLINIC_STAFF: "CLINIC",
  ADMIN: "ADMIN",
} as const satisfies Record<UserRole, SignInType>;

/** The same answer for every reason, so nobody can find out which emails have an account (AUTH-09). */
const signInFailed = () =>
  new APIError("UNAUTHORIZED", {
    code: FAILED_CODE,
    message: "The sign-in details are not correct",
  });

const hasCode = (body: unknown, code: string) =>
  typeof body === "object" &&
  body !== null &&
  "code" in body &&
  body.code === code;

/** Someone with the right password or passkey, who chose another account type than theirs. */
export const isWrongAccountType = (error: unknown) =>
  isAPIError(error) && hasCode(error.body, MISMATCH_CODE);

/**
 * Stops a sign-in as another kind of account than it is. Called just before the session is made, so only
 * after a correct password or passkey: anyone else gets the usual answer, which says nothing (AUTH-09).
 */
export function assertAccountType(
  ctx: { path?: string; headers?: Headers } | null,
  role: UserRole,
) {
  // The second step and a new password also make a session. There the account is already known.
  if (!FIRST_STEP_PATHS.includes(ctx?.path ?? "")) return;
  if (ctx?.headers?.get(ACCOUNT_TYPE_HEADER) === SIGN_IN_TYPE_OF[role]) return;
  throw new APIError("FORBIDDEN", {
    code: MISMATCH_CODE,
    message: "The account is of another type",
  });
}

/** Set while someone has given their password but not their code yet. */
export const getPendingSignIn = (ctx: Context) =>
  ctx.getSignedCookie(
    ctx.context.createAuthCookie("two_factor").name,
    ctx.context.secret,
  );

/** Who tried to sign in, when that is known. */
async function findActor(ctx: Context, pendingSignIn?: string | false | null) {
  const select = { id: true, role: true } as const;
  if (pendingSignIn) {
    const pending =
      await ctx.context.internalAdapter.findVerificationValue(pendingSignIn);
    if (!pending) return null;
    return db.user.findUnique({ where: { id: pending.value }, select });
  }
  const { email } = (ctx.body ?? {}) as { email?: unknown };
  if (typeof email !== "string") return null;
  return db.user.findUnique({ where: { email: email.toLowerCase() }, select });
}

/**
 * Records every sign-in in the audit log and hides why one failed. Must come after `twoFactor()` in the
 * plugin list: only then is it known whether a correct password was enough.
 */
export const signInPlugin = () =>
  ({
    id: "atmen-sign-in",
    // Better Auth sends the error from the hook below with the status of the original one, such as 403
    // for an email that is not confirmed. That would still tell them apart.
    onResponse: async (response) => {
      if (response.ok || response.status === 401) return;
      const body: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      if (!hasCode(body, FAILED_CODE)) return;
      return {
        response: new Response(response.body, {
          status: 401,
          headers: response.headers,
        }),
      };
    },
    hooks: {
      after: [
        {
          matcher: ({ path = "" }) =>
            FIRST_STEP_PATHS.includes(path) ||
            path.startsWith(SECOND_STEP_PREFIX),
          handler: createAuthMiddleware(async (ctx) => {
            const isSecondStep = ctx.path.startsWith(SECOND_STEP_PREFIX);
            const pendingSignIn = isSecondStep && (await getPendingSignIn(ctx));
            // Someone already signed in who is turning two-factor on.
            if (isSecondStep && !pendingSignIn) return;

            const source = {
              resourceType: "session",
              ip: ctx.headers ? getIP(ctx.headers, ctx.context.options) : null,
              userAgent: ctx.headers?.get("user-agent") ?? null,
            };

            if (isAPIError(ctx.context.returned)) {
              const actor = await findActor(ctx, pendingSignIn);
              await writeAudit({
                ...source,
                action: "LOGIN_FAILED",
                actorUserId: actor?.id ?? null,
                actorRole: actor?.role ?? null,
              });
              // After a correct password, "wrong code" gives nothing away.
              // And someone who knows the password may hear that they chose the wrong account type.
              if (!isSecondStep && !isWrongAccountType(ctx.context.returned))
                throw signInFailed();
              return;
            }

            // Null while the code is still needed: the two-factor plugin has closed the session again.
            const { newSession } = ctx.context;
            if (!newSession) return;
            await db.$transaction(async (tx) => {
              const { role } = await tx.user.update({
                where: { id: newSession.user.id },
                data: { lastLoginAt: new Date() },
                select: { role: true },
              });
              await writeAudit(
                {
                  ...source,
                  action: "LOGIN_SUCCEEDED",
                  actorUserId: newSession.user.id,
                  actorRole: role,
                  resourceId: newSession.session.id,
                },
                tx,
              );
            });
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
