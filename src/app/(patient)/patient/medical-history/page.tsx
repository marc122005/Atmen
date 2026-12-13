import { Timeline } from "~/components/records/timeline";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientMedicalHistoryPage() {
  await requirePortal("patient");
  return <Timeline />;
}
