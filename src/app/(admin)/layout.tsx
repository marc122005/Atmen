import type { Metadata } from "next";

import { PortalShell } from "~/components/portal/portal-shell";
import { requirePortal } from "~/server/lib/portal-access";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePortal("admin");
  return (
    <PortalShell portal="admin" session={session}>
      {children}
    </PortalShell>
  );
}
