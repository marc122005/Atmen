import { cn } from "cn";
import Link from "next/link";

import { BrandLogo } from "~/components/brand/brand-logo";
import { LanguageSwitcher } from "~/components/i18n/language-switcher";
import { ROUTES } from "~/lib/routes";

/** The header and page around every auth screen. */
export function AuthShell({
  action,
  className,
  children,
}: {
  /** In the header, before the language button. */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4">
        <Link
          href={ROUTES.home}
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandLogo />
        </Link>
        <div className="flex items-center gap-4">
          {action}
          <LanguageSwitcher />
        </div>
      </header>
      <main className={cn("flex-1 px-4 pt-4 pb-16", className)}>
        {children}
      </main>
    </div>
  );
}

/** One centered card: codes and passwords. */
export function AuthCard({
  icon,
  title,
  intro,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[34.625rem] flex-col gap-6 rounded-3xl border bg-card px-5 py-10 shadow-card sm:px-9">
      <div className="flex flex-col items-center gap-3 text-center">
        <span
          aria-hidden
          className="mb-3 grid size-16 place-items-center rounded-full bg-sage text-primary [&_svg]:size-7"
        >
          {icon}
        </span>
        <h1 className="text-3xl tracking-tight">{title}</h1>
        {intro && (
          <p className="max-w-sm leading-relaxed text-muted-foreground">
            {intro}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
