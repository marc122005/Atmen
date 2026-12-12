import { AuthShell } from "~/components/auth/auth-shell";
import { TwoStepForm } from "~/components/auth/two-step-form";

export default function TwoStepPage() {
  return (
    <AuthShell className="sm:pt-24">
      <TwoStepForm />
    </AuthShell>
  );
}
