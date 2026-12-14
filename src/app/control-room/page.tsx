import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import { AdminSignInForm } from "~/components/auth/admin-sign-in-form";

const ICON_SIZE_PX = 40;

/**
 * Where admins sign in. Nothing public links here, and ROUTES doesn't have it either, because every
 * browser gets those (AUTH-11).
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function AdminSignInPage() {
  const t = await getTranslations("auth.admin");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-admin px-4 py-10">
      <p className="flex items-center gap-2.5 text-lg font-bold text-white">
        <Image
          src="/brand/atmen-icon.svg"
          alt=""
          width={ICON_SIZE_PX}
          height={ICON_SIZE_PX}
          unoptimized
        />
        <span>
          <span lang="en">Atmen</span>{" "}
          <span className="font-semibold text-admin-foreground">
            · {t("place")}
          </span>
        </span>
      </p>
      <div className="flex w-full max-w-110 flex-col gap-5 rounded-3xl bg-card px-5 py-8 sm:px-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>
        <AdminSignInForm />
      </div>
      <p className="text-center text-xs text-admin-foreground">{t("lost")}</p>
    </main>
  );
}
