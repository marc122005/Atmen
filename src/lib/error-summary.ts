const MAX_CAUSE_DEPTH = 3;

/** "P2002", "ECONNREFUSED" or "23P01", but not free text or a phone number. */
const ERROR_CODE = /^(?!\d{6})[A-Z0-9_]{2,40}$/;

export type ErrorSummary = {
  type: string;
  code?: string;
  stack?: string[];
  cause?: ErrorSummary;
};

export function getErrorCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return;
  const { code } = error;
  return typeof code === "string" && ERROR_CODE.test(code) ? code : undefined;
}

/**
 * The safe part of an error for logs (PRIV-04).
 * Messages are left out: Prisma, Postgres and JSON.parse put the user's data inside them.
 */
export function summarizeError(error: Error, depth = 0): ErrorSummary {
  const { cause } = error;
  return {
    type: error.name,
    code: getErrorCode(error),
    // `stack` starts with the message, so keep only the "at file:line" lines.
    stack: error.stack
      ?.split("\n")
      .filter((line) => /^\s+at .+:\d+:\d+\)?$/.test(line))
      .map((line) => line.trim()),
    ...(cause instanceof Error &&
      depth < MAX_CAUSE_DEPTH && { cause: summarizeError(cause, depth + 1) }),
  };
}
