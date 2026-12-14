import { PageTitle } from "~/components/admin-platform/page-title";
import { PlatformSettingsForm } from "~/components/admin-platform/settings-form";
import { SecurityCard } from "~/components/settings/security-card";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminSettingsPage() {
  await requirePortal("admin");
  return (
    <div className="flex flex-col gap-5">
      <PageTitle page="settings" />
      <PlatformSettingsForm />
      <SecurityCard />
    </div>
  );
}
