import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

import { env } from "~/env";
import { toWesternDigits } from "~/lib/digits";

/**
 * The only file that encrypts (PRIV-02). An encrypted value looks like `v1:iv:authTag:ciphertext`,
 * where `v1` is the key it was made with.
 *
 * To change the key: add ENCRYPTION_KEY_V2 to src/env.ts and to `keys` below, and make "v2" current.
 * Keep the old key for as long as any value starts with its version.
 */
const ALGORITHM = "aes-256-gcm";
/** The sizes GCM is designed for. */
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

type Keys = {
  /** Base64 of 32 bytes, by version. */
  keys: Record<string, string>;
  /** Used for new values. The others only read old ones. */
  current: string;
};

export function createEncryption({ keys, current }: Keys) {
  const getKey = (version: string) => {
    const key = Object.hasOwn(keys, version) ? keys[version] : undefined;
    if (!key) throw new Error("Unknown encryption key version");
    return Buffer.from(key, "base64");
  };

  return {
    encrypt: (plaintext: string) => {
      // A new IV every time, so the same text never looks the same twice.
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, getKey(current), iv, {
        authTagLength: AUTH_TAG_BYTES,
      });
      const ciphertext = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
      ]);
      return [
        current,
        ...[iv, cipher.getAuthTag(), ciphertext].map((part) =>
          part.toString("base64"),
        ),
      ].join(":");
    },

    /** Throws if the value was changed, or was made with another key. */
    decrypt: (value: string) => {
      const [version, iv, authTag, ciphertext, ...rest] = value.split(":");
      if (
        !version ||
        !iv ||
        !authTag ||
        ciphertext === undefined ||
        rest.length
      )
        throw new Error("Not an encrypted value");

      const decipher = createDecipheriv(
        ALGORITHM,
        getKey(version),
        Buffer.from(iv, "base64"),
        // Without this, Node would also accept a shortened tag, which is easier to forge.
        { authTagLength: AUTH_TAG_BYTES },
      );
      decipher.setAuthTag(Buffer.from(authTag, "base64"));
      return Buffer.concat([
        decipher.update(ciphertext, "base64"),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}

/** What new values are encrypted with. */
export const CURRENT_KEY = "v1";

export const { encrypt, decrypt } = createEncryption({
  keys: { v1: env.ENCRYPTION_KEY_V1 },
  current: CURRENT_KEY,
});

/**
 * A fingerprint of a value, to search an encrypted column or keep it unique (PRIV-03). The same value
 * always gives the same result, and without HMAC_KEY nobody can try out numbers to find the original.
 * Use "digits" for phones and national IDs: only their digits count, not how they were typed.
 */
export function blindIndex(value: string, kind: "text" | "digits" = "text") {
  const normalized =
    kind === "digits"
      ? toWesternDigits(value).replace(/\D/g, "")
      : value.trim();
  // Otherwise every empty value would look like the same person.
  if (!normalized) throw new Error("Nothing to index");

  return createHmac("sha256", Buffer.from(env.HMAC_KEY, "base64"))
    .update(normalized)
    .digest("hex");
}
