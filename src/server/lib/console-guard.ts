import "server-only";

import { logger } from "./logger";

const REMOVED = "Console text removed (PRIV-04)";

/** Printed stacks start with the error message, which can hold user data. */
const looksLikeError = (text: string) => /error\b|\n/i.test(text);

/**
 * Next.js and libraries print errors with `console.error`, message included, and hosting keeps that output.
 * In production this sends it through our logger instead, which keeps only the type, code and stack.
 */
export function guardConsole() {
  for (const level of ["error", "warn"] as const) {
    console[level] = (...args: unknown[]) => {
      const error = args.find((arg) => arg instanceof Error);
      const [first] = args;
      const isSafe = typeof first === "string" && !looksLikeError(first);
      logger[level](error ? { err: error } : {}, isSafe ? first : REMOVED);
    };
  }
}
