"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import type en from "../../../messages/en.json";

type ErrorCode = keyof (typeof en)["auth"]["errors"];

type AuthError = { code?: string; message?: string };

/** What Better Auth's answers to a code mean to the person typing it. */
export const CODE_ERRORS: Record<string, ErrorCode> = {
  INVALID_CODE: "CODE_FAILED",
  INVALID_BACKUP_CODE: "CODE_FAILED",
  INVALID_TWO_FACTOR_COOKIE: "SIGN_IN_EXPIRED",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "SIGN_IN_EXPIRED",
  ACCOUNT_TEMPORARILY_LOCKED: "CODES_LOCKED",
};

/** The error of a whole auth form. Unknown errors get a general message, never the server's own text. */
export function useAuthError() {
  const t = useTranslations("auth.errors");
  const [error, setError] = useState<string | null>(null);

  const showError = useCallback(
    ({ code, message }: AuthError, meaning?: Record<string, ErrorCode>) => {
      // The only message the server writes for people, in their language.
      if (code === "TOO_MANY_ATTEMPTS" && message) return setError(message);
      const key = meaning?.[code ?? ""] ?? code;
      setError(
        t(key && t.has(key as ErrorCode) ? (key as ErrorCode) : "unexpected"),
      );
    },
    [t],
  );
  const clearError = useCallback(() => setError(null), []);
  return { error, showError, clearError };
}
