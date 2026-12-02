import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export interface Filters {
  start: string;
  end: string;
  category: string;
  department: string;
  vendor: string;
}

export const EMPTY_FILTERS: Filters = { start: "", end: "", category: "", department: "", vendor: "" };

interface Ctx {
  filters: Filters;
  setFilter: (key: keyof Filters, value: string) => void;
  reset: () => void;
  query: string; // "start=...&category=..." (only non-empty)
  activeCount: number;
}

const FiltersContext = createContext<Ctx | null>(null);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const value = useMemo<Ctx>(() => {
    const entries = Object.entries(filters).filter(([, v]) => v);
    return {
      filters,
      setFilter: (key, v) => setFilters((f) => ({ ...f, [key]: v })),
      reset: () => setFilters(EMPTY_FILTERS),
      query: new URLSearchParams(entries).toString(),
      activeCount: entries.length,
    };
  }, [filters]);
  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFilters(): Ctx {
  const ctx = useContext(FiltersContext);
  if (!ctx) throw new Error("useFilters must be used inside FiltersProvider");
  return ctx;
}
