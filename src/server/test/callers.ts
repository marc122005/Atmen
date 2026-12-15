import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { db } from "~/server/db";
import { SIGN_IN_TYPE_OF } from "~/server/lib/sign-in-plugin";
import {
  createBrowser,
  getHeaders,
  signUpBody,
} from "~/server/test/auth-client";

/** Signs up and in for real, with an approved account. */
export async function signUp(email: string, changes: object = {}) {
  const browser = createBrowser();
  const body = signUpBody({ email, ...changes });
  await browser.post("/sign-up/email", body);
  const { id, role } = await db.user.update({
    where: { email },
    data: { emailVerified: true, status: "APPROVED" },
  });
  await browser.signIn(
    { email, password: body.password },
    SIGN_IN_TYPE_OF[role],
  );
  const call = async () =>
    createCaller(await createTRPCContext({ headers: getHeaders(browser) }));
  return { userId: id, browser, call };
}
