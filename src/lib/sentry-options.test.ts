import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";

import { scrubEvent } from "./sentry-options";

const PRIVATE = "Salma Hassan";

const event = (): ErrorEvent => ({
  type: undefined,
  event_id: "abc",
  level: "error",
  environment: "test",
  server_name: PRIVATE,
  message: PRIVATE,
  logentry: { message: PRIVATE },
  transaction: `GET /records?name=${PRIVATE}`,
  extra: { input: PRIVATE },
  tags: { trpc_path: "health.ping", patient: PRIVATE },
  user: {
    id: "user_1",
    email: PRIVATE,
    username: PRIVATE,
    ip_address: "1.1.1.1",
  },
  breadcrumbs: [{ message: PRIVATE, data: { url: PRIVATE } }],
  request: {
    method: "POST",
    url: `https://atmen.test/records?name=${PRIVATE}#${PRIVATE}`,
    data: { name: PRIVATE },
    query_string: PRIVATE,
    cookies: { session: PRIVATE },
    headers: { cookie: PRIVATE },
  },
  contexts: {
    trace: { trace_id: "t", span_id: "s", data: { url: PRIVATE } },
    runtime: { name: "node", version: "26" },
    form: { value: PRIVATE },
  },
  exception: {
    values: [
      {
        type: "TypeError",
        value: `Cannot save ${PRIVATE}`,
        mechanism: { type: "generic", handled: false, data: { v: PRIVATE } },
        stacktrace: {
          frames: [
            {
              filename: "booking.ts",
              function: "book",
              lineno: 12,
              vars: { name: PRIVATE },
              context_line: PRIVATE,
              pre_context: [PRIVATE],
              post_context: [PRIVATE],
            },
          ],
        },
      },
    ],
  },
});

describe("scrubEvent (PRIV-04)", () => {
  it("leaves no private value anywhere in the event", () => {
    expect(JSON.stringify(scrubEvent(event()))).not.toContain(PRIVATE);
  });

  it("drops fields it does not know, so new SDK data stays out", () => {
    const withNewField = { ...event(), somethingNew: PRIVATE };
    expect(JSON.stringify(scrubEvent(withNewField))).not.toContain(PRIVATE);
  });

  it("keeps what is needed to find the bug", () => {
    const scrubbed = scrubEvent(event());
    expect(scrubbed).toMatchObject({
      event_id: "abc",
      level: "error",
      transaction: "GET /records",
      user: { id: "user_1" },
      tags: { trpc_path: "health.ping" },
      request: { method: "POST", url: "https://atmen.test/records" },
      contexts: { trace: { trace_id: "t" }, runtime: { name: "node" } },
    });
    expect(scrubbed.exception?.values?.[0]).toMatchObject({
      type: "TypeError",
      mechanism: { type: "generic", handled: false },
      stacktrace: {
        frames: [{ filename: "booking.ts", function: "book", lineno: 12 }],
      },
    });
  });

  it("hides the code of an emergency card", () => {
    const { request } = scrubEvent({
      ...event(),
      request: { url: "https://atmen.test/e/abc_-123" },
    });
    expect(request?.url).toBe("https://atmen.test/e/[token]");
  });

  it("hides the code of an invitation", () => {
    const { request } = scrubEvent({
      ...event(),
      request: { url: "https://atmen.test/invitation/abc_-123" },
    });
    expect(request?.url).toBe("https://atmen.test/invitation/[token]");
  });

  it("shows the error code in place of the message", () => {
    const originalException = Object.assign(new Error(PRIVATE), {
      code: "P2002",
    });
    const scrubbed = scrubEvent(event(), { originalException });
    expect(scrubbed.exception?.values?.[0]?.value).toBe("P2002");
  });

  it("ignores a code that is not a code", () => {
    const originalException = Object.assign(new Error("x"), { code: PRIVATE });
    const scrubbed = scrubEvent(event(), { originalException });
    expect(JSON.stringify(scrubbed)).not.toContain(PRIVATE);
  });
});
