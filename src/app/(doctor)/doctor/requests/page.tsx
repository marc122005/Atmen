import { RequestsScreen } from "~/components/visits/requests-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorRequestsPage() {
  await requirePortal("doctor");
  return <RequestsScreen />;
}
