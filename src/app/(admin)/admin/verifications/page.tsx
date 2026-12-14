import { VerificationsScreen } from "~/components/admin-verifications/verifications-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminVerificationsPage() {
  await requirePortal("admin");
  return <VerificationsScreen />;
}
