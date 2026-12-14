import { ClinicsScreen } from "~/components/admin-clinics/clinics-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminClinicsPage() {
  await requirePortal("admin");
  return <ClinicsScreen />;
}
