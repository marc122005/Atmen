import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { AuthShell } from "~/components/auth/auth-shell";
import { Button } from "~/components/ui/button";
import { formatDate } from "~/lib/format";
import { ROUTES } from "~/lib/routes";
import type en from "../../../messages/en.json";

type Legal = (typeof en)["legal"];
export type LegalPageName = "privacy" | "terms";

/** Change it whenever the text of the pages changes. */
const UPDATED = new Date("2026-12-14T10:00:00Z");

/** The privacy policy or the terms. In each section, every line of the text is a point of its own. */
export async function LegalPage<Name extends LegalPageName>({
  name,
  sections,
}: {
  name: Name;
  sections: readonly (keyof Legal[Name]["sections"] & string)[];
}) {
  const [t, locale] = await Promise.all([
    getTranslations("legal"),
    getLocale(),
  ]);
  // One of the two, so the names of the texts below are checked.
  const page: LegalPageName = name;
  const other = name === "privacy" ? "terms" : "privacy";
  // The names of the sections are checked by the type of `sections`.
  const text = (section: string, part: "title" | "text") =>
    (t as unknown as (key: string) => string)(
      `${name}.sections.${section}.${part}`,
    );
  return (
    <AuthShell
      action={
        <Button asChild variant="ghost">
          <Link href={ROUTES.start}>{t("myAccount")}</Link>
        </Button>
      }
    >
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <header className="flex flex-col gap-3">
          <h1 className="text-4xl tracking-tight">{t(`${page}.title`)}</h1>
          <p className="text-sm text-muted-foreground">
            {t("updated", { date: formatDate(UPDATED, locale) })}
          </p>
          <p className="text-lg leading-relaxed">{t(`${page}.intro`)}</p>
        </header>
        {sections.map((section) => {
          const points = text(section, "text").split("\n");
          return (
            <section
              key={section}
              aria-labelledby={section}
              className="flex flex-col gap-3"
            >
              <h2 id={section} className="text-xl">
                {text(section, "title")}
              </h2>
              {points.length === 1 ? (
                <p className="leading-relaxed">{points[0]}</p>
              ) : (
                <ul className="flex list-disc flex-col gap-2 ps-5 leading-relaxed">
                  {points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        <footer className="border-t pt-4">
          <Link
            href={ROUTES[other]}
            className="inline-flex min-h-11 items-center rounded-sm font-bold text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {t(`${other}.title`)}
          </Link>
        </footer>
      </article>
    </AuthShell>
  );
}
