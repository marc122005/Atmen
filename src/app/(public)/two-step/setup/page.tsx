import { redirect } from "next/navigation";

import { AuthShell } from "~/components/auth/auth-shell";
import { TwoStepSetup } from "~/components/auth/two-step-setup";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { PORTAL_OF } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";

export default async function TwoStepSetupPage() {
  const session = await getSession();
  if (!session) redirect(ROUTES.signIn);
  // Starting again would replace the key that is already in their app.
  if (session.user.twoFactorEnabled) redirect(ROUTES.start);

  return (
    <AuthShell>
      {/* Everyone gets here from their settings (decision 17). */}
      <TwoStepSetup nextPath={PORTALS[PORTAL_OF[session.user.role]].settings} />
    </AuthShell>
  );
}
