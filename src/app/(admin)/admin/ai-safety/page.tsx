import { getTranslations } from "next-intl/server";

import { AuditLogCard } from "~/components/admin-audit/audit-log-card";
import { IncidentsCard } from "~/components/admin-audit/incidents-card";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminAuditPage() {
  await requirePortal("admin");
  const t = await getTranslations("adminAudit");
  const tPages = await getTranslations("portals.admin");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {tPages("aiSafety")}
        </p>
        <h1 className="text-4xl tracking-tight">{t("title")}</h1>
      </div>
      <IncidentsCard />
      <AuditLogCard />
    </div>
  );
}
