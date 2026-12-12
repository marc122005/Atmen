"use client";

import "~/styles/globals.css";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

import { Button } from "~/components/ui/button";
import { LOCALES, TEXT_DIRECTION } from "~/i18n/config";
import { fontVariables } from "~/styles/fonts";

// Its own small file: this page is in every visitor's bundle, and ar.json + en.json would come with it.
import messages from "../../messages/global-error.json";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * Last resort, shown when the whole page fails. It replaces the root layout, so the language
 * is not known here and both are shown.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ar" dir="rtl" className={fontVariables}>
      <body>
        <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-8 px-4">
          {LOCALES.map((locale) => (
            <section
              key={locale}
              lang={locale}
              dir={TEXT_DIRECTION[locale]}
              className="flex flex-col items-start gap-3"
            >
              <h1 className="text-2xl">{messages[locale].title}</h1>
              <p className="text-muted-foreground">{messages[locale].body}</p>
              <Button onClick={reset}>{messages[locale].retry}</Button>
            </section>
          ))}
        </main>
      </body>
    </html>
  );
}
