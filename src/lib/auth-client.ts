import { passkeyClient } from "@better-auth/passkey/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Calls the auth endpoints from the browser. */
export const authClient = createAuthClient({
  plugins: [twoFactorClient(), passkeyClient()],
});
