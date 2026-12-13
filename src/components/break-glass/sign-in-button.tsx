"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "~/components/ui/button";
import { setReturnPath } from "~/lib/return-path";
import { ROUTES } from "~/lib/routes";

/** Signing in leads back to this card. */
export function SignInButton() {
  const t = useTranslations("breakGlass.signIn");
  return (
    <Button asChild size="lg">
      <Link
        href={ROUTES.signIn}
        onClick={() => setReturnPath(window.location.pathname)}
      >
        {t("action")}
      </Link>
    </Button>
  );
}
