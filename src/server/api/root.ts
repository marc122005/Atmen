import "server-only";

import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/** Primary tRPC router. Register every router from src/server/api/routers here. */
export const appRouter = createTRPCRouter({});

export type AppRouter = typeof appRouter;

/** Server-side caller for the tRPC API. */
export const createCaller = createCallerFactory(appRouter);
