import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";

import threeGenerations from "~/assets/landing/three-generations.jpg";
import { CONTAINER, emOnDark } from "~/components/landing/parts";
import { Photo } from "~/components/media/photo";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";

export function SplitCta() {
  const t = useTranslations("landing.cta");
  return (
    <section className="bg-primary text-primary-foreground">
      <div
        className={cn(
          CONTAINER,
          "grid items-center gap-12 py-16 lg:grid-cols-2 lg:py-22",
        )}
      >
        <Photo
          src={threeGenerations}
          sizes="(min-width: 1024px) 37rem, 100vw"
          className="h-72 rounded-3xl lg:h-[32rem]"
        />
        <div className="flex flex-col items-start gap-6">
          <h2 className="text-4xl leading-tight tracking-tight sm:text-6xl">
            {t.rich("title", { em: emOnDark })}
          </h2>
          <p className="text-lg leading-relaxed">{t("text")}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              asChild
              size="lg"
              variant="outline"
              className="focus-visible:ring-mint focus-visible:ring-offset-primary"
            >
              <Link href={ROUTES.signUp}>{t("patients")}</Link>
            </Button>
            <Button
              asChild
              size="lg"
              className="border border-white hover:bg-primary-hover focus-visible:ring-mint focus-visible:ring-offset-primary"
            >
              <Link href={ROUTES.signUp}>{t("professionals")}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
