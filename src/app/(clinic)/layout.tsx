import { PortalShell } from "~/components/portal/portal-shell";
import { requirePortal } from "~/server/lib/portal-access";

export default async function ClinicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePortal("clinic");
  return (
    <PortalShell portal="clinic" session={session}>
      {children}
    </PortalShell>
  );
}
