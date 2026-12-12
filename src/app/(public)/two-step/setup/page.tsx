import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AuthShell } from "~/components/auth/auth-shell";
import { TwoStepSetup } from "~/components/auth/two-step-setup";
import { ROUTES } from "~/lib/routes";
import { auth } from "~/server/auth";

export default async function TwoStepSetupPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect(ROUTES.signIn);
  // Starting again would replace the key that is already in their app.
  if (session.user.twoFactorEnabled) redirect(ROUTES.home);

  return (
    <AuthShell>
      <TwoStepSetup />
    </AuthShell>
  );
}
