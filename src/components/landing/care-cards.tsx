import { cn } from "cn";
import { useTranslations } from "next-intl";

import doctorWithCouple from "~/assets/landing/doctor-with-couple.jpg";
import labTechnician from "~/assets/landing/lab-technician.jpg";
import paramedicScansCard from "~/assets/landing/paramedic-scans-card.jpg";
import womanWithTablet from "~/assets/landing/woman-with-tablet.jpg";
import { ArrowLink, CONTAINER, em, SECTIONS } from "~/components/landing/parts";
import { Photo } from "~/components/media/photo";
import { Badge } from "~/components/ui/badge";
import { ROUTES } from "~/lib/routes";

const CARDS = [
  { name: "book", href: ROUTES.doctors, photo: doctorWithCouple },
  { name: "file", href: `#${SECTIONS.file}`, photo: womanWithTablet },
  { name: "labs", href: `#${SECTIONS.ai}`, photo: labTechnician },
  { name: "emergency", href: ROUTES.signUp, photo: paramedicScansCard },
] as const;

export function CareCards() {
  const t = useTranslations("landing.care");
  return (
    <section className={cn(CONTAINER, "flex flex-col gap-8 py-16 lg:py-24")}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="max-w-2xl text-4xl leading-tight tracking-tight sm:text-5xl">
          {t.rich("title", { em })}
        </h2>
        <ArrowLink href={ROUTES.signUp}>{t("signUp")}</ArrowLink>
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {CARDS.map(({ name, href, photo }) => (
          <li
            key={name}
            className="flex flex-col overflow-hidden rounded-3xl border bg-card"
          >
            <Photo
              src={photo}
              sizes="(min-width: 1280px) 18rem, (min-width: 640px) 50vw, 100vw"
              className="h-52"
            />
            <div className="flex flex-1 flex-col items-start gap-3 p-6 pb-4">
              <h3 className="text-xl tracking-tight">{t(`${name}.title`)}</h3>
              <Badge>{t(`${name}.price`)}</Badge>
              <p className="flex-1 leading-relaxed text-muted-foreground">
                {t(`${name}.text`)}
              </p>
              <ArrowLink href={href}>{t(`${name}.link`)}</ArrowLink>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
