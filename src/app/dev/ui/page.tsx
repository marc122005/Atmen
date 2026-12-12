import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionsSection } from "./_sections/actions-section";
import { ContentSection } from "./_sections/content-section";
import { FoundationsSection } from "./_sections/foundations-section";

export const metadata: Metadata = { title: "UI kit · Atmen" };

/** Design system reference for development. Returns 404 in production builds. */
export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    // English until the language switcher arrives in task 0.5.
    <main
      lang="en"
      dir="ltr"
      className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-10 sm:px-8"
    >
      <header className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          Design system
        </p>
        <h1 className="text-4xl">
          Atmen UI, <em>in one place</em>
        </h1>
        <p className="text-muted-foreground">
          Every token and base component from the approved design.
        </p>
      </header>
      <FoundationsSection />
      <ActionsSection />
      <ContentSection />
    </main>
  );
}
