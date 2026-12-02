import { useQuery } from "@tanstack/react-query";
import { FilterX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { useFilters, type Filters } from "@/lib/filters";
import { useActiveId } from "@/lib/hooks";
import type { FilterOptions } from "@/lib/types";

const ALL = "__all__";

function FilterSelect({ k, label, options }: { k: keyof Filters; label: string; options: string[] }) {
  const { filters, setFilter } = useFilters();
  return (
    <Select value={filters[k] || ALL} onValueChange={(v: string) => setFilter(k, v === ALL ? "" : v)}>
      <SelectTrigger className="h-8 min-w-[150px] border-line bg-panel text-xs" data-testid={`filter-${k}`} aria-label={label}>
        <SelectValue>{(v) => (v === ALL || !v ? `All ${label.toLowerCase()}` : (v as string))}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All {label.toLowerCase()}</SelectItem>
        {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export default function FilterBar() {
  const activeId = useActiveId();
  const { filters, setFilter, reset, activeCount } = useFilters();
  const { data } = useQuery({
    queryKey: ["filters", activeId],
    queryFn: () => apiGet<FilterOptions>("/filters"),
    enabled: !!activeId,
    staleTime: 5 * 60_000,
  });
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel/60 p-2.5" data-testid="filter-bar">
      <span className="label-caps px-1">Filters</span>
      <Input
        type="date" value={filters.start} min={data?.date_min ?? undefined} max={filters.end || data?.date_max || undefined}
        onChange={(e) => setFilter("start", e.target.value)} className="h-8 w-[150px] border-line bg-panel text-xs"
        aria-label="Start date" data-testid="filter-start-date"
      />
      <span className="text-xs text-muted-foreground">to</span>
      <Input
        type="date" value={filters.end} min={filters.start || data?.date_min || undefined} max={data?.date_max ?? undefined}
        onChange={(e) => setFilter("end", e.target.value)} className="h-8 w-[150px] border-line bg-panel text-xs"
        aria-label="End date" data-testid="filter-end-date"
      />
      <FilterSelect k="category" label="Categories" options={data?.categories ?? []} />
      <FilterSelect k="department" label="Departments" options={data?.departments ?? []} />
      <FilterSelect k="vendor" label="Vendors" options={data?.vendors ?? []} />
      {activeCount > 0 && (
        <Button variant="ghost" size="sm" onClick={reset} data-testid="filter-reset-button" className="text-xs">
          <FilterX className="size-3.5" /> Clear ({activeCount})
        </Button>
      )}
    </div>
  );
}
