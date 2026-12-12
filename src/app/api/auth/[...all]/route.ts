import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "~/server/auth";

/** Sign-up, sign-in, sessions and password reset, all handled by Better Auth (AUTH-01). */
export const { GET, POST } = toNextJsHandler(auth);
