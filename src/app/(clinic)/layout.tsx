import { switchBranch } from "~/app/(clinic)/actions";
import { BranchSwitcher } from "~/components/portal/branch-switcher";
import { PortalShell } from "~/components/portal/portal-shell";
import { requireClinicPortal } from "~/server/lib/clinic-access";

export default async function ClinicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, active } = await requireClinicPortal();
  return (
    <PortalShell
      portal="clinic"
      session={session}
      switcher={
        active?.branchId && (
          <BranchSwitcher
            clinics={active.choices}
            branchId={active.branchId}
            onSwitch={switchBranch}
          />
        )
      }
    >
      {children}
    </PortalShell>
  );
}
