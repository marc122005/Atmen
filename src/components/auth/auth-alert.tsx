import { CircleAlert, CircleCheck } from "lucide-react";

import { Alert, AlertDescription } from "~/components/ui/alert";

export function AuthAlert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success";
  children: React.ReactNode;
}) {
  const isError = tone === "error";
  return (
    <Alert variant={isError ? "destructive" : "success"}>
      {isError ? <CircleAlert aria-hidden /> : <CircleCheck aria-hidden />}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
