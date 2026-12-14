import type {
  ErrorEvent,
  EventHint,
  ExhaustiveDataCollection,
} from "@sentry/nextjs";

import { getErrorCode } from "./error-summary";

const MESSAGE_REMOVED = "Message removed (PRIV-04)";

/** Tags our own code sets. Any other tag is dropped. */
const SAFE_TAGS = ["trpc_path", "trpc_code"];

/** Also without the code of an emergency card or an invitation: whoever has it can use it. */
const withoutQuery = (url: string | undefined) =>
  url?.split(/[?#]/)[0]?.replace(/\/(e|invitation)\/[^/]+/, "/$1/[token]");

type StackFrame = NonNullable<
  NonNullable<
    NonNullable<ErrorEvent["exception"]>["values"]
  >[number]["stacktrace"]
>["frames"];

/** Where the code was, without variable values or the lines around it (which can be page HTML). */
const scrubFrames = (frames: StackFrame) =>
  frames?.map((frame) => ({
    filename: withoutQuery(frame.filename),
    function: frame.function,
    module: frame.module,
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
    platform: frame.platform,
  }));

/**
 * Builds a new event from known safe fields, so anything a future SDK version adds stays out (PRIV-04).
 * Error messages are removed because Prisma, Postgres and JSON.parse put user data inside them.
 */
export function scrubEvent(event: ErrorEvent, hint?: EventHint): ErrorEvent {
  const { trace, runtime, os, browser } = event.contexts ?? {};
  const code = getErrorCode(hint?.originalException);

  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    dist: event.dist,
    sdk: event.sdk,
    debug_meta: event.debug_meta,
    transaction: withoutQuery(event.transaction),
    user: event.user?.id === undefined ? undefined : { id: event.user.id },
    tags: Object.fromEntries(
      Object.entries(event.tags ?? {}).filter(([key]) =>
        SAFE_TAGS.includes(key),
      ),
    ),
    request: event.request && {
      method: event.request.method,
      url: withoutQuery(event.request.url),
    },
    contexts: {
      trace: trace && { trace_id: trace.trace_id, span_id: trace.span_id },
      runtime: runtime && { name: runtime.name, version: runtime.version },
      os: os && { name: os.name, version: os.version },
      browser: browser && { name: browser.name, version: browser.version },
    },
    exception: event.exception && {
      values: event.exception.values?.map((exception, index, all) => ({
        type: exception.type,
        // Sentry lists causes first, so the error that was reported is the last one.
        value: (index === all.length - 1 ? code : undefined) ?? MESSAGE_REMOVED,
        mechanism: exception.mechanism && {
          type: exception.mechanism.type,
          handled: exception.mechanism.handled,
        },
        stacktrace: exception.stacktrace && {
          frames: scrubFrames(exception.stacktrace.frames),
        },
      })),
    },
  };
}

/**
 * Options shared by the browser and the server (OPS-02).
 *
 * Sentry 11 removed `sendDefaultPii` and collects everything by default, so each category is turned off here.
 * `ExhaustiveDataCollection` fails the typecheck when an update adds a category, so it can't slip in.
 */
export const sentryOptions = {
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  } satisfies ExhaustiveDataCollection,
  maxBreadcrumbs: 0,
  beforeSend: scrubEvent,
  // Errors only. Tracing stays off (no tracesSampleRate): each of these would need its own scrubbing.
  beforeSendLog: () => null,
  beforeSendMetric: () => null,
};
