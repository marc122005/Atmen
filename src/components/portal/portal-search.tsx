"use client";

import { cn } from "cn";
import { Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, useContext, useMemo, useState } from "react";

import { type Portal, PORTALS } from "~/lib/portals";

const SearchContext = createContext<{
  text: string;
  setText: (text: string) => void;
}>({ text: "", setText: () => undefined });

/** Never in the URL: what someone searches for can say something about their health (PRIV-05). */
export function PortalSearchProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const value = useMemo(() => ({ text, setText }), [text]);
  return <SearchContext value={value}>{children}</SearchContext>;
}

/** What is typed in the header, for the page that uses it. */
export const usePortalSearch = () => useContext(SearchContext);

/** What the search looks through on this page. Null where it doesn't work yet. */
function getSearched(pathname: string) {
  const { patient, doctor, clinic, admin } = PORTALS;
  if (
    pathname === patient.medicalHistory ||
    // The file of someone in the family.
    pathname.startsWith(`${patient.family}/`)
  )
    return "timelineSearch";
  if (pathname === doctor.patients) return "patientsSearch";
  if (pathname === admin.aiSafety) return "auditSearch";
  if (pathname === admin.clinics) return "clinicsSearch";
  if (pathname === admin.users) return "usersSearch";
  if (pathname === admin.verifications) return "requestsSearch";
  if (pathname === clinic.calendar) return "calendarSearch";
  if (pathname === clinic.finance) return "invoicesSearch";
  if (pathname === clinic.tasks) return "tasksSearch";
  if (pathname === clinic.patients) return "clinicPatientsSearch";
  if (pathname.startsWith(`${doctor.patientRecord}/`)) return "recordSearch";
  return null;
}

/** Only works on the pages that have a search so far. The others get theirs in their own tasks. */
export function PortalSearch({
  portal,
  className,
}: {
  portal: Portal;
  className?: string;
}) {
  const t = useTranslations("portals");
  const { text, setText } = usePortalSearch();
  const pathname = usePathname();
  const searched = getSearched(pathname);

  return (
    <div className={cn("relative w-full", className)}>
      <Search
        aria-hidden
        className="absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        type="search"
        disabled={!searched}
        value={text}
        maxLength={100}
        onChange={({ target }) => setText(target.value)}
        aria-label={t("search")}
        placeholder={t(searched ?? `${portal}Search`)}
        className="h-11 w-full rounded-full border bg-card ps-11 pe-4 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}
