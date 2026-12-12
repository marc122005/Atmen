import "~/styles/globals.css";

import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { TEXT_DIRECTION } from "~/i18n/config";
import { fontVariables } from "~/styles/fonts";
import { TRPCReactProvider } from "~/trpc/react";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");

  return {
    title: t("title"),
    icons: [{ rel: "icon", url: "/brand/atmen-icon.svg" }],
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  // The /dev/ui texts are used on the server only, so they are not sent to browsers.
  const { devUi, ...clientMessages } = await getMessages();

  return (
    <html lang={locale} dir={TEXT_DIRECTION[locale]} className={fontVariables}>
      <body>
        <NextIntlClientProvider messages={clientMessages}>
          <TRPCReactProvider>{children}</TRPCReactProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
