import { PortalShell } from "~/components/portal/portal-shell";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePortal("patient");
  return (
    <PortalShell portal="patient" session={session}>
      {children}
    </PortalShell>
  );
}
