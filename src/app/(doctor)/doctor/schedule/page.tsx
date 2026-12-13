import { ScheduleScreen } from "~/components/schedule/schedule-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorSchedulePage() {
  await requirePortal("doctor");
  return <ScheduleScreen />;
}
