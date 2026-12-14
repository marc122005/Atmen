import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { BrandLogo } from "~/components/brand/brand-logo";
import {
  CONTAINER,
  FOCUS_RING_INVERSE,
  SECTIONS,
} from "~/components/landing/parts";
import { ROUTES } from "~/lib/routes";
import { toCairo } from "~/lib/time";

/** Only pages that exist. */
const COLUMNS = [
  {
    name: "patients",
    links: [
      { name: "findDoctor", href: ROUTES.doctors },
      { name: "ai", href: `#${SECTIONS.ai}` },
      { name: "signUp", href: ROUTES.signUp },
    ],
  },
  {
    name: "professionals",
    links: [
      { name: "doctors", href: `#${SECTIONS.doctors}` },
      { name: "clinics", href: `#${SECTIONS.clinics}` },
      { name: "signIn", href: ROUTES.signIn },
    ],
  },
  {
    name: "company",
    links: [
      { name: "why", href: `#${SECTIONS.why}` },
      { name: "file", href: `#${SECTIONS.file}` },
      { name: "privacy", href: ROUTES.privacy },
      { name: "terms", href: ROUTES.terms },
    ],
  },
] as const;

export function LandingFooter() {
  const t = useTranslations("landing.footer");
  return (
    <footer className="bg-admin text-white">
      <div className={cn(CONTAINER, "flex flex-col gap-12 pt-16 pb-8")}>
        <div className="flex flex-wrap justify-between gap-10">
          <div className="flex max-w-sm flex-col gap-4">
            <BrandLogo tone="inverse" />
            <p className="leading-relaxed text-mint">{t("about")}</p>
          </div>
          <nav
            aria-label={t("label")}
            className="flex flex-wrap gap-x-16 gap-y-8"
          >
            {COLUMNS.map(({ name, links }) => (
              <div key={name}>
                <h2 className="pb-1 text-base font-bold tracking-normal">
                  {t(`${name}.title`)}
                </h2>
                <ul>
                  {links.map((link) => (
                    <li key={link.name}>
                      <Link
                        href={link.href}
                        className={cn(
                          "inline-flex min-h-11 min-w-11 items-center text-mint underline-offset-4 hover:underline",
                          FOCUS_RING_INVERSE,
                        )}
                      >
                        {t(`links.${link.name}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <p className="border-t border-admin-surface pt-6 text-sm text-mint">
          {t("rights", { year: toCairo(new Date()).date.slice(0, 4) })}
        </p>
      </div>
    </footer>
  );
}
