import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "~/components/auth/auth-shell";
import { DirectoryFiltersProvider } from "~/components/directory/directory-filters";
import { Button } from "~/components/ui/button";
import { ROUTES } from "~/lib/routes";

/** For everyone, also without an account. */
export default async function DoctorsLayout({
  children,
}: LayoutProps<"/doctors">) {
  const t = await getTranslations("directory");
  return (
    <AuthShell
      action={
        <Button asChild variant="ghost">
          {/* Goes to sign in, or to the portal of whoever is signed in. */}
          <Link href={ROUTES.start}>{t("myAccount")}</Link>
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-6xl lg:px-4">
        <DirectoryFiltersProvider>{children}</DirectoryFiltersProvider>
      </div>
    </AuthShell>
  );
}
