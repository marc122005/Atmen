import { randomBytes } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { blindIndex, createEncryption, decrypt, encrypt } from "./encryption";

vi.mock("~/env", () => ({
  env: {
    ENCRYPTION_KEY_V1: Buffer.alloc(32, 1).toString("base64"),
    HMAC_KEY: Buffer.alloc(32, 2).toString("base64"),
  },
}));

const newKey = () => randomBytes(32).toString("base64");
const replacePart = (parts: string[], index: number, bytes: Buffer) =>
  parts
    .map((part, i) => (i === index ? bytes.toString("base64") : part))
    .join(":");
const TEXT = "ملاحظة خاصة: 29203141234567 🩺";

describe("encryption (TEST-04)", () => {
  it("gives back exactly what was encrypted", () => {
    for (const text of [TEXT, "", "a:b:c", "x".repeat(10_000)]) {
      const value = encrypt(text);
      expect(value).toMatch(/^v1:[^:]+:[^:]+:[^:]*$/);
      expect(decrypt(value)).toBe(text);
    }
  });

  it("looks different every time", () => {
    const values = Array.from({ length: 100 }, () => encrypt(TEXT));
    const ivs = values.map((value) => value.split(":")[1]);
    expect(new Set(ivs).size).toBe(100);
    expect(new Set(values).size).toBe(100);
  });

  it("rejects a value that was changed in any part", () => {
    const parts = encrypt(TEXT).split(":");
    for (const index of [1, 2, 3]) {
      const bytes = Buffer.from(parts[index]!, "base64");
      bytes[0]! ^= 1;
      expect(() => decrypt(replacePart(parts, index, bytes))).toThrow();
    }
  });

  it("rejects a shortened authentication tag", () => {
    const parts = encrypt(TEXT).split(":");
    const tag = Buffer.from(parts[2]!, "base64").subarray(0, 4);
    expect(() => decrypt(replacePart(parts, 2, tag))).toThrow();
  });

  it("rejects text that was never encrypted", () => {
    for (const value of ["", "29203141234567", "v1:a:b", "v1:a:b:c:d"])
      expect(() => decrypt(value)).toThrow("Not an encrypted value");
  });

  it("rejects the wrong key", () => {
    const other = createEncryption({ keys: { v1: newKey() }, current: "v1" });
    expect(() => other.decrypt(encrypt(TEXT))).toThrow();
  });

  it("still reads old values after the key changes", () => {
    const v1 = newKey();
    const before = createEncryption({ keys: { v1 }, current: "v1" });
    const after = createEncryption({
      keys: { v1, v2: newKey() },
      current: "v2",
    });
    expect(after.decrypt(before.encrypt(TEXT))).toBe(TEXT);
    const value = after.encrypt(TEXT);
    expect(value).toMatch(/^v2:/);
    expect(after.decrypt(value)).toBe(TEXT);
    expect(() => before.decrypt(value)).toThrow(
      "Unknown encryption key version",
    );
  });
});

describe("blindIndex (PRIV-03)", () => {
  it("is always the same for the same value, and different for another", () => {
    expect(blindIndex("29203141234567")).toBe(blindIndex("29203141234567"));
    expect(blindIndex("29203141234567")).not.toBe(blindIndex("29203141234568"));
    expect(blindIndex("29203141234567")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ignores how a number was typed", () => {
    const expected = blindIndex("01002219044", "digits");
    for (const typed of [" 0100 221 9044 ", "0100-221-9044", "٠١٠٠٢٢١٩٠٤٤"])
      expect(blindIndex(typed, "digits")).toBe(expected);
    expect(blindIndex("  token ")).toBe(blindIndex("token"));
  });

  it("refuses an empty value", () => {
    expect(() => blindIndex("  ")).toThrow("Nothing to index");
    expect(() => blindIndex("abc", "digits")).toThrow("Nothing to index");
  });
});
