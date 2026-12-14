import { SignInScreen } from "~/components/auth/sign-in-screen";
import { AuthShell } from "~/components/auth/auth-shell";

/** The parameters are added by the links in our emails, and after a password change. */
export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  const { account, email, error, password, session } = await searchParams;
  const notice = error
    ? "linkInvalid"
    : email === "confirmed"
      ? "emailConfirmed"
      : password === "changed"
        ? "passwordChanged"
        : session === "expired"
          ? "sessionExpired"
          : account === "closed"
            ? "accountClosed"
            : null;

  return (
    <AuthShell className="sm:pt-16">
      <SignInScreen notice={notice} />
    </AuthShell>
  );
}
