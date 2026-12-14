import { PageTitle } from "~/components/admin-platform/page-title";
import { SecurityScreen } from "~/components/admin-platform/security-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminSecurityPage() {
  await requirePortal("admin");
  return (
    <div className="flex flex-col gap-5">
      <PageTitle page="security" />
      <SecurityScreen />
    </div>
  );
}
