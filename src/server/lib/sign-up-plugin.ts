import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";

import { signUpSchema } from "~/schemas/auth";
import {
  findSignUpProblem,
  isEmailTaken,
  type SignUpProblem,
} from "~/server/services/sign-up";

export const SIGN_UP_PATH = "/sign-up/email";

export const refuseSignUp = (code: SignUpProblem) =>
  new APIError(code.endsWith("_TAKEN") ? "CONFLICT" : "BAD_REQUEST", {
    code,
    message: "Check the sign-up details",
  });

/**
 * Checks a sign-up before an account is made. Must stay after rateLimitPlugin, which limits trying out
 * emails and license numbers.
 */
export const signUpPlugin = () =>
  ({
    id: "atmen-sign-up",
    hooks: {
      before: [
        {
          matcher: ({ path }) => path === SIGN_UP_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const { data } = signUpSchema.safeParse(ctx.body);
            const problem = data
              ? await findSignUpProblem(data)
              : "INVALID_SIGN_UP";
            if (problem) throw refuseSignUp(problem);
          }),
        },
      ],
      after: [
        {
          // Someone else used the email since the check above, and the database refused the second account.
          matcher: ({ path }) => path === SIGN_UP_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            if (!isAPIError(ctx.context.returned)) return;
            const { data } = signUpSchema.safeParse(ctx.body);
            if (
              ctx.context.returned.body?.code === "FAILED_TO_CREATE_USER" &&
              data &&
              (await isEmailTaken(data.email))
            )
              throw refuseSignUp("EMAIL_TAKEN");
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
