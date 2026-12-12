import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";

import { LanguageSwitcher } from "~/components/i18n/language-switcher";

import { ActionsSection } from "./_sections/actions-section";
import { ContentSection } from "./_sections/content-section";
import { FormatsSection } from "./_sections/formats-section";
import { FoundationsSection } from "./_sections/foundations-section";
import { emphasis } from "./_sections/rich-text";

export const metadata: Metadata = { title: "UI kit · Atmen" };

/** Design system reference for development. Returns 404 in production builds. */
export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();

  const t = useTranslations("devUi");

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-10 sm:px-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl">{t.rich("title", emphasis)}</h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        <LanguageSwitcher />
      </header>
      <FoundationsSection />
      <FormatsSection />
      <ActionsSection />
      <ContentSection />
    </main>
  );
}
