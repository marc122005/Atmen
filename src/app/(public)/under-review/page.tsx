import { CircleX, Hourglass } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { AuthCard, AuthShell } from "~/components/auth/auth-shell";
import { SignOutButton } from "~/components/portal/sign-out-button";
import { ROUTES } from "~/lib/routes";
import { getStartPath } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";
import { getRefusalReason } from "~/server/services/admin-verifications";

/** All a doctor or clinic sees until an admin has approved their license (AUTH-03). */
export default async function UnderReviewPage() {
  const session = await getSession();
  const path = getStartPath(session?.user);
  if (path !== ROUTES.underReview) redirect(path);

  const t = await getTranslations("portals");
  const isRejected = session?.user.status === "REJECTED";
  const reason = isRejected && (await getRefusalReason(session.user.id));
  const texts = isRejected ? "rejected" : "underReview";

  return (
    <AuthShell className="sm:pt-24">
      <AuthCard
        icon={isRejected ? <CircleX /> : <Hourglass />}
        title={t(`${texts}.title`)}
        intro={t(`${texts}.body`)}
      >
        {reason && (
          <div className="flex flex-col gap-1 rounded-lg bg-secondary p-4">
            <h2 className="text-base">{t("rejected.reason")}</h2>
            <p className="break-words">
              <bdi>{reason}</bdi>
            </p>
          </div>
        )}
        <SignOutButton look="full" />
      </AuthCard>
    </AuthShell>
  );
}
