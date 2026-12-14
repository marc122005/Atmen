import { authClient } from "~/lib/auth-client";
import { ROUTES } from "~/lib/routes";

/** The sign-out someone asked for, while it is under way or done. True once it worked. */
let chosen: Promise<boolean> | null = null;

const endSession = () =>
  authClient.signOut().then(
    ({ error }) => !error,
    () => false,
  );

// Both load a whole new page, so nothing of this person stays in the browser's memory.

/** For the sign-out button. False if it didn't work, and then the page stays open. */
export async function signOut() {
  chosen = endSession();
  const isSignedOut = await chosen;
  if (isSignedOut) window.location.assign(ROUTES.signIn);
  else chosen = null;
  return isSignedOut;
}

/** For someone who just closed their account. Their session is over already, but the cookie isn't gone. */
export async function leaveClosedAccount() {
  chosen = Promise.resolve(true);
  await endSession();
  window.location.assign(ROUTES.accountClosed);
}

/**
 * For when the session is over. While someone is signing out it is over too, but then it is not because
 * they were away. Otherwise the page goes away even without a connection: someone else may be looking.
 */
export async function leaveExpiredSession() {
  if (await chosen) return;
  await endSession();
  window.location.assign(ROUTES.sessionExpired);
}
