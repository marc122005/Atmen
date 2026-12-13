"use client";

import { createContext, useContext, useMemo, useState } from "react";

import { type DirectoryForm, NO_FILTERS } from "~/schemas/directory";

const FiltersContext = createContext<{
  filters: DirectoryForm;
  setFilters: (filters: DirectoryForm) => void;
}>({ filters: NO_FILTERS, setFilters: () => undefined });

/**
 * Keeps the search while someone looks at a doctor and comes back. Not in the URL: what people look for
 * can say something about their health (PRIV-05).
 */
export function DirectoryFiltersProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const value = useMemo(() => ({ filters, setFilters }), [filters]);
  return <FiltersContext value={value}>{children}</FiltersContext>;
}

export const useDirectoryFilters = () => useContext(FiltersContext);
