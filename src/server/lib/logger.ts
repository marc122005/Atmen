import "server-only";

import type { DestinationStream, Level } from "pino";
import pino from "pino";

import { summarizeError } from "~/lib/error-summary";

const REDACTED = "[Redacted]";
const MAX_DEPTH = 8;

/** Any field whose name contains one of these is redacted: `name` also covers `fullName`. */
const PRIVATE_WORDS = [
  "name",
  "nationalid",
  "mrn",
  "phone",
  "mobile",
  "email",
  "address",
  "birth",
  "password",
  "secret",
  "token",
  "cookie",
  "authorization",
  "diagnos",
  "symptom",
  "allerg",
  "medic",
  "result",
  "reason",
  "note",
  "body",
  "input",
];

const isPrivate = (key: string) => {
  const plainKey = key.toLowerCase().replace(/[_-]/g, "");
  return PRIVATE_WORDS.some((word) => plainKey.includes(word));
};

function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return summarizeError(value);
  if (value instanceof Date) return value;
  if (typeof value !== "object" || value === null) return value;
  // Also stops circular objects.
  if (depth >= MAX_DEPTH) return "[Too deep]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  return redactFields(value, depth);
}

const redactFields = (fields: object, depth = 0): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      isPrivate(key) ? REDACTED : redact(value, depth + 1),
    ]),
  );

type LoggerOptions = { level: Level | "silent"; stream?: DestinationStream };

/** Exported for tests. Use `logger`. */
export function createLogger({ level, stream }: LoggerOptions) {
  const options: pino.LoggerOptions = {
    level,
    // No process id or host name.
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    // pino's own `redact` needs the exact path of every field, so nested ones would get through.
    formatters: { level: (label) => ({ level: label }), log: redactFields },
    hooks: {
      logMethod([first, second], log) {
        // Only (fields, message) or (message) are printed. Format arguments ("%o") would skip redaction,
        // and pino would otherwise use an error's own message as the log message.
        if (typeof first === "string") return log.call(this, first);
        const fields = (
          first instanceof Error ? { err: first } : first
        ) as object;
        const message = typeof second === "string" ? second : "";
        return log.call(this, fields, message);
      },
    },
  };
  const root = stream ? pino(options, stream) : pino(options);

  // pino writes child fields straight to the output, without the `log` formatter above.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- `this` is passed with call() below
  const createChild = root.child;
  root.child = function (this: typeof root, fields, childOptions) {
    return createChild.call(this, redactFields(fields), childOptions);
  } as typeof root.child;

  return root;
}

const LEVELS = {
  development: "debug",
  test: "silent",
  production: "info",
} as const satisfies Record<typeof process.env.NODE_ENV, Level | "silent">;

/**
 * The only logger in the project (CODE-08). Log ids and counts, never names or medical data (PRIV-04):
 * `logger.info({ appointmentId }, "appointment booked")`. Never put a value inside the message text.
 */
export const logger = createLogger({ level: LEVELS[process.env.NODE_ENV] });
