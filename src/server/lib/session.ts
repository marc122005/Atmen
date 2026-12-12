import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { auth } from "~/server/auth";

/**
 * Who is asking, for pages and layouts. Read once per request. It doesn't extend the session, because a
 * page can't send the new cookie: IdleGuard does that from the browser.
 */
export const getSession = cache(async () =>
  auth.api.getSession({
    headers: await headers(),
    query: { disableRefresh: true },
  }),
);
