import "server-only";

import { TRPCError } from "@trpc/server";

import type { Locale } from "~/i18n/config";
import { MAX_PAGE_SIZE } from "~/lib/constants";
import { db } from "~/server/db";

/** What protects an account. Never a session's token, which would let a page's script sign in with it. */
export async function getSecurity(userId: string, currentSessionId: string) {
  const [user, passkeys, sessions] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { twoFactorEnabled: true },
    }),
    db.passkey.findMany({
      where: { userId },
      orderBy: { id: "asc" },
      take: MAX_PAGE_SIZE,
      select: { id: true, name: true, createdAt: true },
    }),
    db.session.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
      orderBy: { updatedAt: "desc" },
      take: MAX_PAGE_SIZE,
      select: { id: true, userAgent: true, updatedAt: true },
    }),
  ]);
  return {
    twoFactorEnabled: user.twoFactorEnabled,
    passkeys,
    sessions: sessions.map((session) => ({
      ...session,
      isCurrent: session.id === currentSessionId,
    })),
  };
}

export async function signOutDevice(userId: string, sessionId: string) {
  const { count } = await db.session.deleteMany({
    where: { id: sessionId, userId },
  });
  if (!count) throw new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });
}

export async function signOutOtherDevices(
  userId: string,
  currentSessionId: string,
) {
  await db.session.deleteMany({
    where: { userId, id: { not: currentSessionId } },
  });
}

/** The language of the emails someone gets. What they see on a page is in a cookie (decision 11). */
export async function saveLocale(userId: string, locale: Locale) {
  await db.user.update({
    where: { id: userId },
    data: { locale },
    select: { id: true },
  });
}
