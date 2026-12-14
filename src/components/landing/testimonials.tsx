import { cn } from "cn";
import { Quote } from "lucide-react";
import { useTranslations } from "next-intl";

import { CONTAINER } from "~/components/landing/parts";

const QUOTES = ["patient", "doctor", "owner"] as const;

/** Placeholders in square brackets, never invented people. */
export function Testimonials() {
  const t = useTranslations("landing.testimonials");
  return (
    <section aria-label={t("label")} className="bg-sand">
      <ul className={cn(CONTAINER, "grid gap-6 py-14 md:grid-cols-3 lg:py-20")}>
        {QUOTES.map((name) => (
          <li key={name}>
            <figure className="flex h-full flex-col gap-5 rounded-3xl bg-card p-8">
              <Quote aria-hidden className="size-7 text-terracotta" />
              <blockquote className="flex-1 text-xl leading-snug font-bold">
                {t(`${name}.quote`)}
              </blockquote>
              <figcaption className="text-sm">
                <span className="block font-bold">{t(`${name}.name`)}</span>
                <span className="text-muted-foreground">
                  {t(`${name}.about`)}
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
