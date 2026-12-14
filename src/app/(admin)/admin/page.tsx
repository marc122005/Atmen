import { IncidentsCard } from "~/components/admin-audit/incidents-card";
import {
  HealthCard,
  OverviewNumbers,
  RecentCard,
} from "~/components/admin-platform/overview";
import { PageTitle } from "~/components/admin-platform/page-title";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminHomePage() {
  await requirePortal("admin");
  return (
    <div className="flex flex-col gap-5">
      <PageTitle page="home" />
      <OverviewNumbers />
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <IncidentsCard />
          <HealthCard />
        </div>
        <RecentCard />
      </div>
    </div>
  );
}
