import "~/styles/globals.css";

import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Tajawal } from "next/font/google";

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

export const metadata: Metadata = {
  title: "Atmen | أطمن",
  icons: [{ rel: "icon", url: "/brand/atmen-icon.svg" }],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${jakarta.variable} ${tajawal.variable}`}
    >
      <body>
        <TRPCReactProvider>{children}</TRPCReactProvider>
      </body>
    </html>
  );
}
