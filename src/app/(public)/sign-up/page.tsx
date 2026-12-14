import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { AuthShell } from "~/components/auth/auth-shell";
import { SignUpScreen } from "~/components/auth/sign-up-screen";
import { ROUTES } from "~/lib/routes";
import { listAreas, listSpecialties } from "~/server/services/directory";

export default async function SignUpPage() {
  const [t, locale, specialties, areas] = await Promise.all([
    getTranslations("auth"),
    getLocale(),
    listSpecialties(),
    listAreas(),
  ]);
  const name = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;

  return (
    <AuthShell
      action={
        <p className="text-sm text-muted-foreground">
          <span className="max-sm:sr-only">{t("signUp.haveAccount")} </span>
          <Link
            href={ROUTES.signIn}
            className="inline-flex min-h-11 min-w-11 items-center justify-end font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t("tabs.signIn")}
          </Link>
        </p>
      }
    >
      <SignUpScreen
        specialties={specialties.map((item) => ({
          id: item.id,
          name: name(item),
        }))}
        areas={areas.map((item) => ({
          id: item.id,
          name: name(item),
          governorate: item.governorate,
        }))}
      />
    </AuthShell>
  );
}
