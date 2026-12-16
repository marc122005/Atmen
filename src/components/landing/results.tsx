import { cn } from "cn";
import { useTranslations } from "next-intl";

import clinicLobby from "~/assets/landing/clinic-lobby.jpg";
import { CONTAINER, emOnDark } from "~/components/landing/parts";
import { Photo } from "~/components/media/photo";

const STATS = ["visits", "labs", "minutes", "waiting"] as const;

/** Placeholders in square brackets until a pilot gives real results. */
export function Results() {
  const t = useTranslations("landing.results");
  return (
    <section className="relative isolate text-white">
      <Photo
        src={clinicLobby}
        sizes="100vw"
        className="absolute! inset-0 -z-20"
      />
      <div className="absolute inset-0 -z-10 bg-primary-hover/90" />
      <div className={cn(CONTAINER, "flex flex-col gap-12 py-16 lg:py-24")}>
        <h2 className="max-w-2xl text-4xl leading-tight tracking-tight sm:text-5xl">
          {t.rich("title", { em: emOnDark })}
        </h2>
        <ul className="grid gap-8 sm:grid-cols-2 xl:grid-cols-4">
          {STATS.map((name) => (
            <li key={name} className="flex flex-col gap-2">
              <span className="text-5xl font-extrabold tracking-tight text-mint">
                {t(`${name}.value`)}
              </span>
              <span className="max-w-64 leading-relaxed">
                {t.rich(`${name}.text`, {
                  b: (chunks) => <strong>{chunks}</strong>,
                })}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-mint">{t("note")}</p>
      </div>
    </section>
  );
}
