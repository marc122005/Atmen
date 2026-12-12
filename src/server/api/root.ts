import "server-only";

import { consentRouter } from "~/server/api/routers/consent";
import { fileRouter } from "~/server/api/routers/file";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/** Primary tRPC router. Register every router from src/server/api/routers here. */
export const appRouter = createTRPCRouter({
  consent: consentRouter,
  file: fileRouter,
});

export type AppRouter = typeof appRouter;

/** Server-side caller for the tRPC API. */
export const createCaller = createCallerFactory(appRouter);
