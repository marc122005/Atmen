import { PatientsScreen } from "~/components/patients/patients-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorPatientsPage() {
  await requirePortal("doctor");
  return <PatientsScreen />;
}
