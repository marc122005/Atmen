import { FamilyScreen } from "~/components/family/family-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientFamilyPage() {
  await requirePortal("patient");
  return <FamilyScreen />;
}
