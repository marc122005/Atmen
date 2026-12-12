import { CircleX, Hourglass } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { AuthCard, AuthShell } from "~/components/auth/auth-shell";
import { SignOutButton } from "~/components/portal/sign-out-button";
import { ROUTES } from "~/lib/routes";
import { getStartPath } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";

/** All a doctor or clinic sees until an admin has approved their license (AUTH-03). */
export default async function UnderReviewPage() {
  const session = await getSession();
  const path = getStartPath(session?.user);
  if (path !== ROUTES.underReview) redirect(path);

  const t = await getTranslations("portals");
  const isRejected = session?.user.status === "REJECTED";
  const texts = isRejected ? "rejected" : "underReview";

  return (
    <AuthShell className="sm:pt-24">
      <AuthCard
        icon={isRejected ? <CircleX /> : <Hourglass />}
        title={t(`${texts}.title`)}
        intro={t(`${texts}.body`)}
      >
        <SignOutButton look="full" />
      </AuthCard>
    </AuthShell>
  );
}
