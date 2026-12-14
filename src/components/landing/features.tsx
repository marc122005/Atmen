import { cn } from "cn";
import { useTranslations } from "next-intl";

import { CONTAINER, em, Eyebrow, SECTIONS } from "~/components/landing/parts";

const FEATURES = [
  { name: "verified", id: undefined },
  { name: "ai", id: SECTIONS.ai },
  { name: "control", id: SECTIONS.file },
] as const;
const SPECIALTIES = [
  "cardiology",
  "dentistry",
  "eyes",
  "pediatrics",
  "dermatology",
  "more",
] as const;

export function Features() {
  const t = useTranslations("landing.features");
  return (
    <section id={SECTIONS.why} className="scroll-mt-4 border-t bg-card">
      <div className={cn(CONTAINER, "flex flex-col gap-10 py-16 lg:py-24")}>
        <div className="flex flex-col gap-3">
          <Eyebrow>{t("eyebrow")}</Eyebrow>
          <h2 className="max-w-3xl text-4xl leading-tight tracking-tight sm:text-5xl">
            {t.rich("title", { em })}
          </h2>
        </div>
        <ul className="grid gap-10 md:grid-cols-3">
          {FEATURES.map(({ name, id }) => (
            <li
              key={name}
              id={id}
              className="flex scroll-mt-4 flex-col gap-3 border-t-3 border-primary pt-6"
            >
              <h3 className="text-2xl tracking-tight">{t(`${name}.title`)}</h3>
              <p className="text-lg leading-relaxed text-muted-foreground">
                {t(`${name}.text`)}
              </p>
              {name === "verified" && (
                <ul className="flex flex-wrap gap-2">
                  {SPECIALTIES.map((specialty) => (
                    <li
                      key={specialty}
                      className="rounded-full bg-sand px-3 py-1.5 text-xs font-bold"
                    >
                      {t(`specialties.${specialty}`)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
