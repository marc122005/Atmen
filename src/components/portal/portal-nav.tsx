"use client";

import { cn } from "cn";
import {
  BadgeCheck,
  Building2,
  Calendar,
  CalendarCheck,
  FileText,
  FlaskConical,
  House,
  Inbox,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Lock,
  type LucideIcon,
  QrCode,
  Settings,
  ShieldCheck,
  Sparkles,
  SquareCheck,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { type Portal, type PortalPage, PORTALS } from "~/lib/portals";

const ICONS: { [P in Portal]: Record<PortalPage<P>, LucideIcon> } = {
  patient: {
    home: House,
    medicalHistory: FileText,
    aiAssistant: Sparkles,
    book: Calendar,
    calendar: CalendarCheck,
    labAnalyzer: FlaskConical,
    access: ShieldCheck,
    emergencyCard: QrCode,
    family: Users,
    settings: Settings,
  },
  doctor: {
    home: House,
    schedule: Calendar,
    requests: Inbox,
    patients: Users,
    patientRecord: FileText,
    aiAssistant: Sparkles,
    video: Video,
    settings: Settings,
  },
  clinic: {
    home: House,
    calendar: Calendar,
    doctors: BadgeCheck,
    patients: Users,
    finance: Wallet,
    aiAssistant: Sparkles,
    tasks: SquareCheck,
    settings: Settings,
  },
  admin: {
    home: LayoutGrid,
    verifications: BadgeCheck,
    users: KeyRound,
    clinics: Building2,
    aiSafety: ListChecks,
    security: Lock,
    settings: Settings,
  },
};

export function PortalNav<P extends Portal>({ portal }: { portal: P }) {
  const t = useTranslations("portals");
  const pathname = usePathname();
  const pages = PORTALS[portal];
  const icons: Record<string, LucideIcon> = ICONS[portal];
  const isAdmin = portal === "admin";

  return (
    <nav aria-label={t("menu")}>
      <ul className="flex flex-col gap-0.5">
        {Object.entries<string>(pages).map(([page, href]) => {
          const Icon = icons[page]!;
          const isCurrent =
            pathname === href ||
            (page !== "home" && pathname.startsWith(`${href}/`));
          return (
            <li key={page}>
              <Link
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-md px-3.5 text-[0.9375rem] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isAdmin
                    ? "text-admin-foreground hover:bg-admin-surface focus-visible:ring-mint aria-[current=page]:bg-primary aria-[current=page]:text-white"
                    : "text-muted-foreground hover:bg-sand aria-[current=page]:bg-sage aria-[current=page]:text-primary",
                )}
              >
                <Icon aria-hidden strokeWidth={1.75} className="size-5" />
                {t(`${portal}.${page}` as Parameters<typeof t>[0])}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
