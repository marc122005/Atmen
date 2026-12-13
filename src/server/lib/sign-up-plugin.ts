import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";

import { signUpSchema } from "~/schemas/auth";
import {
  findSignUpProblem,
  type SignUpProblem,
} from "~/server/services/sign-up";

export const SIGN_UP_PATH = "/sign-up/email";

const refuse = (code: SignUpProblem) =>
  new APIError(code === "LICENSE_TAKEN" ? "CONFLICT" : "BAD_REQUEST", {
    code,
    message: "Check the sign-up details",
  });

/**
 * Checks a sign-up before anything else looks at the email, so the answer can't depend on whether the
 * email has an account. Must stay after rateLimitPlugin, which limits trying out license numbers.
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
            if (problem) throw refuse(problem);
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
