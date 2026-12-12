import { PortalShell } from "~/components/portal/portal-shell";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePortal("doctor");
  return (
    <PortalShell portal="doctor" session={session}>
      {children}
    </PortalShell>
  );
}
