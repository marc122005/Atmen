import { MailOpen, MailX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { AuthCard, AuthShell } from "~/components/auth/auth-shell";
import {
  AnswerButtons,
  SignInToJoin,
  StaffAccountForm,
} from "~/components/clinic-team/join-clinic";
import { SignOutButton } from "~/components/portal/sign-out-button";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";
import { getSession } from "~/server/lib/session";
import {
  findInvitation,
  getInvitationProblem,
} from "~/server/services/clinic-invitations";

/** Whoever has the address can use the invitation, so it stays out of search engines and other sites. */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Where the link in an invitation to a clinic leads. */
export default async function InvitationPage({
  params,
}: PageProps<"/invitation/[token]">) {
  const { token } = await params;
  const [invitation, session, locale, t] = await Promise.all([
    findInvitation(token),
    getSession(),
    getLocale(),
    getTranslations("clinicInvitation"),
  ]);

  if (!invitation)
    return (
      <AuthShell className="sm:pt-24">
        <AuthCard
          icon={<MailX />}
          title={t("notFound.title")}
          intro={t("notFound.body")}
        >
          {null}
        </AuthCard>
      </AuthShell>
    );

  const { clinic, memberRole, hasAccount } = invitation;
  const problem = session && getInvitationProblem(invitation, session.user);

  const getAnswer = () => {
    if (problem)
      return (
        <>
          <p className="text-center">
            {t(problem === "OTHER_EMAIL" ? "otherEmail" : "otherRole")}
          </p>
          <SignOutButton look="full" />
        </>
      );
    if (session) return <AnswerButtons token={token} />;
    if (hasAccount) return <SignInToJoin />;
    if (memberRole === "STAFF") return <StaffAccountForm token={token} />;
    return (
      <>
        <p className="text-center">{t("doctorSignUp")}</p>
        <Button asChild size="lg">
          <Link href={ROUTES.signUp}>{t("signUp")}</Link>
        </Button>
      </>
    );
  };

  return (
    <AuthShell className="sm:pt-24">
      <AuthCard
        icon={<MailOpen />}
        title={t("title", {
          clinic: locale === "ar" ? clinic.nameAr : clinic.nameEn,
        })}
        intro={t(memberRole === "DOCTOR" ? "asDoctor" : "asStaff")}
      >
        {getAnswer()}
      </AuthCard>
    </AuthShell>
  );
}
