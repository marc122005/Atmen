import { getTranslations } from "next-intl/server";

import { TaskBoard } from "~/components/clinic-tasks/task-board";
import { Card } from "~/components/ui/card";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicTasksPage() {
  const { active } = await requireClinicPortal();
  if (active) return <TaskBoard />;
  const [t, tPages] = await Promise.all([
    getTranslations("clinicSettings"),
    getTranslations("portals.clinic"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl tracking-tight">{tPages("tasks")}</h1>
      <Card className="px-5.5">
        <p>{t("noClinic")}</p>
      </Card>
    </div>
  );
}
