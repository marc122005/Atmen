import { QrCode, ShieldX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { AuthCard, AuthShell } from "~/components/auth/auth-shell";
import { BreakGlassScreen } from "~/components/break-glass/break-glass-screen";
import { SignInButton } from "~/components/break-glass/sign-in-button";
import { IdleGuard } from "~/components/portal/idle-guard";
import { Button } from "~/components/ui/button";
import { SESSION_IDLE_SECONDS } from "~/lib/constants";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { getStartPath } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";
import { findCard } from "~/server/services/break-glass";

/** The address has the code of a patient's card, so it stays out of search engines and other sites. */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Where the QR code of an emergency card leads. Printed cards have this address. */
export default async function EmergencyAccessPage({
  params,
}: PageProps<"/e/[token]">) {
  const [{ token }, session, t] = await Promise.all([
    params,
    getSession(),
    getTranslations("breakGlass"),
  ]);
  const startPath = getStartPath(session?.user);

  if (!session || startPath === ROUTES.signIn)
    return (
      <AuthShell className="sm:pt-24">
        <AuthCard icon={<QrCode />} title={t("title")} intro={t("signIn.body")}>
          <SignInButton />
        </AuthCard>
      </AuthShell>
    );

  // Before looking for the card: nobody else finds out if a code is real.
  if (startPath !== PORTALS.doctor.home)
    return (
      <AuthShell className="sm:pt-24">
        <AuthCard
          icon={<ShieldX />}
          title={t("notAllowed.title")}
          intro={t("notAllowed.body")}
        >
          <Button asChild size="lg">
            <Link href={ROUTES.start}>{t("notAllowed.action")}</Link>
          </Button>
        </AuthCard>
      </AuthShell>
    );

  const card = await findCard(session.user.id, token);
  return (
    <AuthShell className="sm:pt-12">
      {card ? (
        <BreakGlassScreen token={token} openAccessId={card.accessId} />
      ) : (
        <AuthCard
          icon={<QrCode />}
          title={t("notFound.title")}
          intro={t("notFound.body")}
        >
          {null}
        </AuthCard>
      )}
      <IdleGuard idleSeconds={SESSION_IDLE_SECONDS.DOCTOR} />
    </AuthShell>
  );
}
