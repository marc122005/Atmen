import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";

import doctorShowsAtmen from "~/assets/landing/doctor-shows-atmen.jpg";
import familyAtPediatrician from "~/assets/landing/family-at-pediatrician.jpg";
import { CONTAINER, em, Eyebrow } from "~/components/landing/parts";
import { Photo } from "~/components/media/photo";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";

export function Hero() {
  const t = useTranslations("landing.hero");
  return (
    <section
      className={cn(
        CONTAINER,
        "grid items-center gap-12 py-14 lg:grid-cols-2 lg:py-20",
      )}
    >
      <div className="flex flex-col items-start gap-6">
        <Eyebrow>{t("eyebrow")}</Eyebrow>
        <h1 className="text-5xl leading-[1.05] tracking-tight sm:text-6xl xl:text-[4.25rem] rtl:leading-tight">
          {t.rich("title", { em })}
        </h1>
        <p className="max-w-lg text-lg leading-relaxed text-muted-foreground sm:text-xl">
          {t("intro")}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href={ROUTES.signUp}>{t("start")}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={ROUTES.doctors}>{t("explore")}</Link>
          </Button>
        </div>
      </div>
      {/* What the product looks like, not real people. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="relative min-h-96 sm:min-h-[31rem]">
          <Photo
            src={doctorShowsAtmen}
            preload
            focus="object-[60%_50%]"
            sizes="(min-width: 1024px) 24rem, (min-width: 640px) 50vw, 100vw"
            className="absolute inset-0 rounded-3xl"
          />
          <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            >
              {t("visit.initials")}
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-bold">{t("visit.doctor")}</p>
              <p className="text-muted-foreground">{t("visit.when")}</p>
            </div>
            <Badge>{t("visit.status")}</Badge>
          </div>
        </div>
        <div className="grid gap-4">
          <div className="relative min-h-52">
            <Photo
              src={familyAtPediatrician}
              sizes="(min-width: 1024px) 18rem, (min-width: 640px) 50vw, 100vw"
              className="absolute inset-0 rounded-3xl"
            />
            <span className="absolute start-4 top-4 rounded-full bg-card px-3 py-1.5 text-xs font-bold">
              {t("family")}
            </span>
          </div>
          <div className="flex min-h-64 flex-col items-start justify-between gap-6 rounded-3xl bg-primary p-5 text-primary-foreground">
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">
              {t("lab.label")}
            </span>
            <p className="text-lg leading-snug font-bold">{t("lab.text")}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
