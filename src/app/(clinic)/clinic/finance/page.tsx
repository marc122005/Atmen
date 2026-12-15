import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { FinanceScreen } from "~/components/clinic-finance/finance-screen";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";
import { can, ROLE_IN_CLINIC } from "~/server/lib/permissions";

const idSchema = z.uuid().optional().catch(undefined);

/** `visit` comes from completing one, and `invoice` is the one that was open before a refresh. */
export default async function ClinicFinancePage({
  searchParams,
}: PageProps<"/clinic/finance">) {
  const [{ active }, { visit, invoice }] = await Promise.all([
    requireClinicPortal(),
    searchParams,
  ]);
  if (active?.branchId)
    return (
      <FinanceScreen
        key={active.branchId}
        branchId={active.branchId}
        visitId={idSchema.parse(visit)}
        invoiceId={idSchema.parse(invoice)}
        hasReport={can(ROLE_IN_CLINIC[active.memberRole], "finances:manage")}
      />
    );
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("finance")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
