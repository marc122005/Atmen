"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "~/components/ui/button";
import { setReturnPath } from "~/lib/return-path";
import { ROUTES } from "~/lib/routes";

/** Signing in leads back to booking this doctor. */
export function SignInToBook({ path }: { path: string }) {
  const t = useTranslations("booking");
  return (
    <Button asChild size="lg">
      <Link href={ROUTES.signIn} onClick={() => setReturnPath(path)}>
        {t("bookThis")}
      </Link>
    </Button>
  );
}
