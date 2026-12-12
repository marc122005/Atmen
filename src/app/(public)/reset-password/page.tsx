import { AuthShell } from "~/components/auth/auth-shell";
import { ResetPasswordForm } from "~/components/auth/reset-password-form";

/** Opened by the link in the email, which adds a token, or an error when it is too old. */
export default async function ResetPasswordPage({
  searchParams,
}: PageProps<"/reset-password">) {
  const { token } = await searchParams;

  return (
    <AuthShell className="sm:pt-24">
      <ResetPasswordForm token={typeof token === "string" ? token : null} />
    </AuthShell>
  );
}
