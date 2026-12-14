import { cn } from "cn";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { BrandLogo } from "~/components/brand/brand-logo";
import { LanguageSwitcher } from "~/components/i18n/language-switcher";
import { IdleGuard } from "~/components/portal/idle-guard";
import { NotificationBell } from "~/components/portal/notification-bell";
import { PortalMenu } from "~/components/portal/portal-menu";
import { PortalNav } from "~/components/portal/portal-nav";
import {
  PortalSearch,
  PortalSearchProvider,
} from "~/components/portal/portal-search";
import { SignOutButton } from "~/components/portal/sign-out-button";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { SESSION_IDLE_SECONDS } from "~/lib/constants";
import { getInitials } from "~/lib/initials";
import { type Portal, PORTALS } from "~/lib/portals";
import type { requirePortal } from "~/server/lib/portal-access";
import { getPlatformSettings } from "~/server/services/platform-settings";
import { getPortalIdentity } from "~/server/services/portal-identity";

type Identity = Awaited<ReturnType<typeof getPortalIdentity>>;

/** The sidebar and header around every page of a portal. `session` comes from requirePortal. */
export async function PortalShell({
  portal,
  session: { user, session },
  switcher,
  children,
}: {
  portal: Portal;
  session: Awaited<ReturnType<typeof requirePortal>>;
  /** In the header, to choose what the pages are about. */
  switcher?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [t, { bookingsPaused }, identity] = await Promise.all([
    getTranslations("portals"),
    getPlatformSettings(),
    getPortalIdentity(portal, user.id, session.activeClinicId),
  ]);
  const sidebar = (
    <Sidebar portal={portal} userName={user.name} identity={identity} />
  );

  return (
    <PortalSearchProvider>
      <div className="flex min-h-screen">
        <a
          href="#content"
          className="sr-only z-50 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
        >
          {t("skip")}
        </a>
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-e lg:block print:hidden">
          {sidebar}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex min-h-18 items-center gap-3 border-b px-4 py-3 sm:px-8 print:hidden">
            <PortalMenu>{sidebar}</PortalMenu>
            <PortalSearch
              portal={portal}
              className="hidden max-w-104 sm:block"
            />
            <div className="ms-auto flex min-w-0 items-center gap-2">
              {switcher}
              <LanguageSwitcher />
              <NotificationBell />
            </div>
          </header>
          <main
            id="content"
            tabIndex={-1}
            className="flex-1 p-4 outline-none sm:p-8 print:p-0"
          >
            {bookingsPaused && (
              <Alert
                variant="warning"
                role="status"
                className="mb-5 print:hidden"
              >
                <AlertDescription>{t("bookingsPaused")}</AlertDescription>
              </Alert>
            )}
            {children}
          </main>
        </div>
        <IdleGuard idleSeconds={SESSION_IDLE_SECONDS[user.role]} />
      </div>
    </PortalSearchProvider>
  );
}

function Sidebar({
  portal,
  userName,
  identity,
}: {
  portal: Portal;
  userName: string;
  identity: Identity;
}) {
  const t = useTranslations("portals");
  const isAdmin = portal === "admin";
  const { name, detail } = useIdentityText(portal, userName, identity);

  return (
    <div
      className={cn(
        "flex h-full flex-col gap-4 overflow-y-auto px-3.5 py-5",
        isAdmin ? "bg-admin" : "bg-card",
      )}
    >
      <div className="flex flex-col items-start gap-4 px-1.5">
        <Link
          href={PORTALS[portal].home}
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo tone={isAdmin ? "inverse" : "default"} />
        </Link>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            isAdmin
              ? "bg-admin-surface text-white"
              : "bg-sand text-muted-foreground",
          )}
        >
          {t(`${portal}Account`)}
        </span>
      </div>
      <PortalNav portal={portal} />
      <div
        className={cn(
          "mt-auto flex items-center gap-2.5 border-t px-2 pt-3",
          isAdmin && "border-admin-surface",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid size-9.5 shrink-0 place-items-center rounded-full text-sm font-bold",
            isAdmin ? "bg-admin-surface text-white" : "bg-sage text-primary",
          )}
        >
          {getInitials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[0.8125rem] font-bold break-words",
              isAdmin && "text-white",
            )}
          >
            {name}
          </p>
          {detail && (
            <p
              className={cn(
                "text-xs break-words",
                isAdmin ? "text-admin-foreground" : "text-muted-foreground",
              )}
            >
              {detail}
            </p>
          )}
        </div>
        <SignOutButton look={isAdmin ? "iconOnDark" : "icon"} />
      </div>
    </div>
  );
}

function useIdentityText(
  portal: Portal,
  userName: string,
  { mrn, specialty, clinic, memberRole }: Identity,
) {
  const t = useTranslations("portals");
  const isArabic = useLocale() === "ar";
  const inLanguage = (names?: { nameAr: string; nameEn: string }) =>
    names && (isArabic ? names.nameAr : names.nameEn);

  if (portal === "admin") return { name: userName, detail: t("restricted") };
  if (portal === "patient") return { name: userName, detail: mrn };
  const parts =
    portal === "doctor"
      ? [inLanguage(specialty), inLanguage(clinic)]
      : [memberRole && t(`memberRole.${memberRole}`), userName];
  return {
    name: (portal === "clinic" ? inLanguage(clinic) : undefined) ?? userName,
    detail: parts.filter(Boolean).join(" · "),
  };
}
