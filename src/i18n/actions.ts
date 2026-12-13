"use server";

import { cookies } from "next/headers";

import type { Locale } from "~/i18n/config";
import { LOCALE_COOKIE } from "~/i18n/config";
import { localeSchema } from "~/schemas/locale";
import { getSession } from "~/server/lib/session";
import { saveLocale } from "~/server/services/account-settings";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Saves the language. Setting the cookie makes Next.js render the page again in it. */
export async function setLocale(locale: Locale) {
  // A server action is a public endpoint, so the type alone guarantees nothing.
  const parsed = localeSchema.safeParse(locale);
  if (!parsed.success) return;

  (await cookies()).set(LOCALE_COOKIE, parsed.data, {
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  // Emails are sent in the language of the account.
  const session = await getSession();
  if (session) await saveLocale(session.user.id, parsed.data);
}
