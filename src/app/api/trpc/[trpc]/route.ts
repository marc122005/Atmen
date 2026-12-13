import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { NextRequest } from "next/server";

import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { reportTRPCError } from "~/server/lib/report-error";

const handler = (req: NextRequest) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    // The browser sends queries as POST, so their input is not in the URL (PRIV-05).
    allowMethodOverride: true,
    createContext: ({ resHeaders }) =>
      createTRPCContext({ headers: req.headers, resHeaders }),
    onError: ({ path, error }) => reportTRPCError(error, path),
  });

export { handler as GET, handler as POST };
