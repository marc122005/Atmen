import { Hammer } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Card } from "~/components/ui/card";
import type { Portal, PortalPage } from "~/lib/portals";
import { requirePortal } from "~/server/lib/portal-access";

/** Stands in for a screen until its own task builds it. */
export async function PlaceholderPage<P extends Portal>({
  portal,
  page,
}: {
  portal: P;
  page: PortalPage<P>;
}) {
  await requirePortal(portal);
  const t = await getTranslations("portals");

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">
        {t(`${portal}.${String(page)}` as Parameters<typeof t>[0])}
      </h1>
      <Card className="items-center gap-3 px-6 py-16 text-center">
        <Hammer aria-hidden className="size-8 text-primary" />
        <p className="text-lg font-bold">{t("placeholder.title")}</p>
        <p className="text-muted-foreground">{t("placeholder.body")}</p>
      </Card>
    </div>
  );
}
