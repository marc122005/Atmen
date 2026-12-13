import { redirect } from "next/navigation";

import { AuthShell } from "~/components/auth/auth-shell";
import { TwoStepSetup } from "~/components/auth/two-step-setup";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { getSession } from "~/server/lib/session";

export default async function TwoStepSetupPage() {
  const session = await getSession();
  if (!session) redirect(ROUTES.signIn);
  // Starting again would replace the key that is already in their app.
  if (session.user.twoFactorEnabled) redirect(ROUTES.start);

  return (
    <AuthShell>
      {/* Patients choose this in their settings. Everyone else is sent here before they can start. */}
      <TwoStepSetup
        nextPath={
          session.user.role === "PATIENT"
            ? PORTALS.patient.settings
            : ROUTES.start
        }
      />
    </AuthShell>
  );
}
