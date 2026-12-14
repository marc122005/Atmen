import { describe, expect, it } from "vitest";

import { getSecurityHeaders } from "./security-headers";

const getPolicy = (changes: object = {}) =>
  getSecurityHeaders({
    storageUrl: "https://files.example.test/base",
    sentryDsn: undefined,
    isDevelopment: false,
    ...changes,
  }).find(({ key }) => key === "Content-Security-Policy")!.value;

describe("getSecurityHeaders", () => {
  it("has every header of ENV-06", () => {
    const keys = getSecurityHeaders({
      storageUrl: "https://files.example.test",
      sentryDsn: undefined,
      isDevelopment: false,
    }).map(({ key }) => key);
    expect(keys).toEqual([
      "Content-Security-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]);
  });

  it("only lets the browser talk to our server and the file storage", () => {
    const policy = getPolicy();
    expect(policy).toContain(
      "connect-src 'self' https://files.example.test; object-src 'none'",
    );
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toContain("ws:");
  });

  it("adds where errors go, without the key of the project", () => {
    const policy = getPolicy({
      sentryDsn: "https://publickey@errors.example.test/42",
    });
    expect(policy).toContain(
      "connect-src 'self' https://files.example.test https://errors.example.test;",
    );
    expect(policy).not.toContain("publickey");
  });

  it("lets React and live reload work in development", () => {
    const policy = getPolicy({ isDevelopment: true });
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("ws:");
  });
});
