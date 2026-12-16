import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";

import familyAtHome from "~/assets/landing/family-at-home.jpg";
import { ArrowLink, CONTAINER, em, SECTIONS } from "~/components/landing/parts";
import { Photo } from "~/components/media/photo";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";

const AUDIENCES = [
  { name: "patients", id: SECTIONS.patients },
  { name: "families", id: undefined },
  { name: "doctors", id: SECTIONS.doctors },
  { name: "clinics", id: SECTIONS.clinics },
] as const;

export function Audiences() {
  const t = useTranslations("landing.audiences");
  return (
    <section
      className={cn(CONTAINER, "flex flex-col gap-8 py-16 text-start lg:py-24")}
    >
      <h2 className="text-center text-4xl leading-tight tracking-tight sm:text-5xl">
        {t.rich("title", { em })}
      </h2>
      <Photo
        src={familyAtHome}
        focus="object-[50%_30%]"
        sizes="(min-width: 1280px) 77rem, 100vw"
        className="h-64 rounded-3xl sm:h-96"
      />
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {AUDIENCES.map(({ name, id }) => (
          <li
            key={name}
            id={id}
            className={cn(
              "flex scroll-mt-4 flex-col items-start gap-3 rounded-3xl border p-7 pb-5",
              name === "clinics" ? "border-sage bg-sage" : "bg-card",
            )}
          >
            <h3 className="text-2xl tracking-tight">{t(`${name}.title`)}</h3>
            <p
              className={cn(
                "flex-1 leading-relaxed",
                name !== "clinics" && "text-muted-foreground",
              )}
            >
              {t(`${name}.text`)}
            </p>
            <ArrowLink href={ROUTES.signUp}>{t(`${name}.link`)}</ArrowLink>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-center gap-4 self-center rounded-3xl bg-sand px-6 py-3.5 text-center">
        <p className="font-semibold">{t("check.text")}</p>
        <Button asChild>
          <Link href={ROUTES.doctors}>{t("check.link")}</Link>
        </Button>
      </div>
    </section>
  );
}
