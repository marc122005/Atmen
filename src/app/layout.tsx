import "~/styles/globals.css";

import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Tajawal } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { TEXT_DIRECTION } from "~/i18n/config";
import { TRPCReactProvider } from "~/trpc/react";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-jakarta",
  // The generated fallback is Arial, which has Arabic letters and would win over Tajawal.
  adjustFontFallback: false,
});

const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  variable: "--font-tajawal",
});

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
    <html
      lang={locale}
      dir={TEXT_DIRECTION[locale]}
      className={`${jakarta.variable} ${tajawal.variable}`}
    >
      <body>
        <NextIntlClientProvider messages={clientMessages}>
          <TRPCReactProvider>{children}</TRPCReactProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
