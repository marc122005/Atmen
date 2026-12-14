"use client";

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchStreamLink, splitLink } from "@trpc/client";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { useState } from "react";
import SuperJSON from "superjson";

import type { AppRouter } from "~/server/api/root";
import { BACKGROUND_HEADER } from "./background";
import { createQueryClient } from "./query-client";

let browserQueryClient: QueryClient | undefined;

const getQueryClient = () => {
  // Server: a new client per request, so users never share cached data.
  if (typeof window === "undefined") return createQueryClient();
  // Browser: one client for the whole session.
  browserQueryClient ??= createQueryClient();
  return browserQueryClient;
};

const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();
export { useTRPC };

export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;

const createLink = (headers: Record<string, string> = {}) =>
  httpBatchStreamLink<AppRouter>({
    transformer: SuperJSON,
    url: getBaseUrl() + "/api/trpc",
    // Queries too: otherwise what someone searches for would be in the URL (PRIV-05).
    methodOverride: "POST",
    headers: { "x-trpc-source": "nextjs-react", ...headers },
  });

export function TRPCReactProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();

  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      // No loggerLink, not even in development: it prints inputs, such as a national ID, and Next.js
      // copies the browser's console to the server's log (PRIV-04).
      links: [
        splitLink({
          condition: ({ context }) => context.isBackground === true,
          // Apart from the rest, or that wouldn't extend the session either.
          true: createLink({ [BACKGROUND_HEADER]: "1" }),
          false: createLink(),
        }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}

function getBaseUrl() {
  if (typeof window !== "undefined") return window.location.origin;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}
