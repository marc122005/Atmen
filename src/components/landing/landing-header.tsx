import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { BrandLogo } from "~/components/brand/brand-logo";
import { LanguageSwitcher } from "~/components/i18n/language-switcher";
import {
  CONTAINER,
  FOCUS_RING,
  FOCUS_RING_INVERSE,
  SECTIONS,
} from "~/components/landing/parts";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";

const LINKS = ["patients", "doctors", "clinics", "ai", "why"] as const;

export function LandingHeader() {
  const t = useTranslations("landing");
  return (
    <header>
      <div className="bg-primary-hover text-white">
        <p
          className={cn(
            CONTAINER,
            "flex flex-wrap items-center justify-center gap-x-3 text-center text-sm",
          )}
        >
          <span className="max-sm:pt-2">{t("banner.text")}</span>
          <Link
            href={ROUTES.signIn}
            className={cn(
              "inline-flex min-h-11 items-center font-bold underline underline-offset-4",
              FOCUS_RING_INVERSE,
            )}
          >
            {t("banner.link")}
          </Link>
        </p>
      </div>
      <div className="border-b">
        <div
          className={cn(
            CONTAINER,
            "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3",
          )}
        >
          <Link href={ROUTES.home} className={FOCUS_RING}>
            <BrandLogo />
          </Link>
          <nav
            aria-label={t("nav.label")}
            className="flex flex-1 items-center gap-6 max-lg:hidden"
          >
            {LINKS.map((name) => (
              <a
                key={name}
                href={`#${SECTIONS[name]}`}
                className={cn(
                  "inline-flex min-h-11 items-center text-sm font-semibold hover:text-primary",
                  FOCUS_RING,
                )}
              >
                {t(`nav.${name}`)}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Button asChild variant="ghost" className="text-foreground">
              <Link href={ROUTES.signIn}>{t("nav.signIn")}</Link>
            </Button>
            <Button asChild className="max-sm:hidden">
              <Link href={ROUTES.signUp}>{t("nav.register")}</Link>
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
