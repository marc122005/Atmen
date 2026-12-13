import { EmergencyCardScreen } from "~/components/emergency-card/emergency-card-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientEmergencyCardPage() {
  await requirePortal("patient");
  return <EmergencyCardScreen />;
}
