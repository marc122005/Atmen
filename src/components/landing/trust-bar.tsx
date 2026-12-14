import { cn } from "cn";
import { useTranslations } from "next-intl";

import { CONTAINER, em } from "~/components/landing/parts";

const CLINICS = ["heart", "wellness", "eye", "family", "dental"] as const;

export function TrustBar() {
  const t = useTranslations("landing.trust");
  return (
    <section className="bg-sand">
      <div
        className={cn(
          CONTAINER,
          "flex flex-col items-center gap-5 py-10 text-center",
        )}
      >
        <h2 className="text-xl tracking-tight sm:text-2xl">
          {t.rich("title", { em })}
        </h2>
        <ul className="flex flex-wrap justify-center gap-x-10 gap-y-3 font-bold text-muted-foreground">
          {CLINICS.map((clinic) => (
            <li key={clinic}>{t(`clinics.${clinic}`)}</li>
          ))}
        </ul>
        {/* Goes away together with the example names. */}
        <p className="text-xs text-muted-foreground">{t("note")}</p>
      </div>
    </section>
  );
}
