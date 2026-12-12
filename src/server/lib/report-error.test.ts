import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

import { reportTRPCError } from "./report-error";

describe("reportTRPCError", () => {
  beforeEach(() => {
    captureException.mockReset();
  });

  it("sends the original error behind a server error to Sentry", () => {
    const original = new TypeError("boom");
    const error = new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      cause: original,
    });

    reportTRPCError(error, "health.ping");

    expect(captureException).toHaveBeenCalledExactlyOnceWith(original, {
      tags: { trpc_path: "health.ping", trpc_code: "INTERNAL_SERVER_ERROR" },
    });
  });

  it("does not send expected rejections", () => {
    reportTRPCError(new TRPCError({ code: "BAD_REQUEST" }), "health.ping");
    expect(captureException).not.toHaveBeenCalled();
  });
});
