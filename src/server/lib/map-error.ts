import "server-only";

import { TRPCError } from "@trpc/server";

import { Prisma } from "../../../generated/prisma/client";

/** Prisma's errors that are about the request, not a bug. */
const CODE_OF = {
  // Unique: it already exists.
  P2002: "CONFLICT",
  // Foreign key: an id that doesn't exist, or belongs to another clinic (API-05).
  P2003: "NOT_FOUND",
  P2025: "NOT_FOUND",
  // Two transactions got in each other's way.
  P2034: "CONFLICT",
} as const satisfies Record<string, TRPCError["code"]>;

/** Gives errors from the database the right code (API-04). Others stay as they are. */
export function mapError(error: TRPCError): TRPCError {
  const { cause } = error;
  if (
    error.code !== "INTERNAL_SERVER_ERROR" ||
    !(cause instanceof Prisma.PrismaClientKnownRequestError) ||
    !Object.hasOwn(CODE_OF, cause.code)
  )
    return error;
  const code = CODE_OF[cause.code as keyof typeof CODE_OF];
  return new TRPCError({ code, message: code, cause });
}

/**
 * What the user may read. An error's own message can hold a table name or SQL, so only messages we
 * wrote ourselves in a TRPCError are kept (API-04).
 */
export const getPublicMessage = ({ code, message, cause }: TRPCError) =>
  code === "INTERNAL_SERVER_ERROR" || message === cause?.message
    ? code
    : message;
