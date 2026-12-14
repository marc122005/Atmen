import { useTranslations } from "next-intl";

export function PageTitle({
  page,
}: {
  page: "home" | "security" | "settings";
}) {
  const t = useTranslations("adminPlatform.titles");
  const tPages = useTranslations("portals.admin");
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-bold tracking-wide text-primary uppercase">
        {tPages(page)}
      </p>
      <h1 className="text-4xl tracking-tight">{t(page)}</h1>
    </div>
  );
}
