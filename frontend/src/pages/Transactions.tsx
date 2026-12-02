import { Fragment, useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import FilterBar from "@/components/FilterBar";
import { EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { useActiveId } from "@/lib/hooks";
import { carbon, errorMessage, money, num } from "@/lib/format";
import type { TransactionPage } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLUMNS: { key: string; label: string; align?: "right" }[] = [
  { key: "date", label: "Date" },
  { key: "vendor", label: "Vendor" },
  { key: "category", label: "Category" },
  { key: "department", label: "Department" },
  { key: "amount", label: "Amount", align: "right" },
  { key: "co2e_kg", label: "CO₂e", align: "right" },
];

export default function Transactions() {
  const activeId = useActiveId();
  const { query: filterQuery } = useFilters();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState("date");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [filterQuery, activeId]);

  const params = new URLSearchParams(filterQuery);
  if (debounced) params.set("q", debounced);
  params.set("sort", sort);
  params.set("order", order);
  params.set("page", String(page));
  params.set("page_size", String(pageSize));
  const qs = params.toString();

  const q = useQuery({
    queryKey: ["transactions", activeId, qs],
    queryFn: () => apiGet<TransactionPage>(`/transactions?${qs}`),
    enabled: !!activeId,
    placeholderData: keepPreviousData,
  });
  const data = q.isError ? undefined : q.data;

  const toggleSort = (key: string) => {
    if (sort === key) setOrder(order === "asc" ? "desc" : "asc");
    else { setSort(key); setOrder(key === "vendor" || key === "category" || key === "department" ? "asc" : "desc"); }
    setPage(1);
  };

  return (
    <div>
      <PageHeader eyebrow="Transactions explorer" title="Every line item, searchable"
        description="Server-side paging, sorting and search — fast even on hundreds of thousands of rows." />
      <FilterBar />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vendor, description, invoice or ID…"
            className="h-9 border-line bg-panel pl-8 text-sm" data-testid="transactions-search-input" />
        </div>
        <p className="text-xs text-muted-foreground" data-testid="transactions-total">
          {data ? <><span className="num text-foreground">{num(data.total)}</span> matching transactions</> : "Loading…"}
          {q.isFetching && data && <span className="ml-2 text-emerald-glow">updating…</span>}
        </p>
      </div>

      {q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} testId="transactions-error" />
      ) : (
        <div className="panel overflow-hidden">
          <Table data-testid="transactions-data-table">
            <TableHeader className="sticky top-0 bg-panel-2">
              <TableRow className="border-line hover:bg-transparent">
                {COLUMNS.map((c) => (
                  <TableHead key={c.key} className={cn("h-10", c.align === "right" && "text-right")}>
                    <button type="button" onClick={() => toggleSort(c.key)} data-testid={`transactions-sort-${c.key}`}
                      className={cn("inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-foreground",
                        sort === c.key ? "text-emerald-glow" : "text-muted-foreground")}>
                      {c.label}
                      {sort === c.key && (order === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data && Array.from({ length: 10 }, (_, i) => (
                <TableRow key={i} className="border-line"><TableCell colSpan={6}><Skeleton className="h-5" /></TableCell></TableRow>
              ))}
              {data?.items.map((t) => (
                <Fragment key={t.txn_id}>
                  <TableRow onClick={() => setExpanded(expanded === t.txn_id ? null : t.txn_id)}
                    className="cursor-pointer border-line transition-colors hover:bg-white/[0.02]" data-testid={`transaction-row-${t.txn_id}`}>
                    <TableCell className="num text-xs text-muted-foreground">{t.date}</TableCell>
                    <TableCell className="max-w-[260px]">
                      <p className="truncate text-sm font-medium">{t.vendor}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{t.description}</p>
                    </TableCell>
                    <TableCell><Badge variant="outline" className="border-line text-[11px]">{t.category}</Badge></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{t.department}</TableCell>
                    <TableCell className="num text-right text-sm">{money(t.amount)}</TableCell>
                    <TableCell className="num text-right text-xs text-emerald-300">{carbon(t.co2e_kg)}</TableCell>
                  </TableRow>
                  {expanded === t.txn_id && (
                    <TableRow className="border-line bg-panel-2/60 hover:bg-panel-2/60" data-testid={`transaction-detail-${t.txn_id}`}>
                      <TableCell colSpan={6}>
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 py-1 text-xs md:grid-cols-4">
                          {[["Transaction ID", t.txn_id], ["Invoice", t.invoice_no ?? "—"], ["Scope", t.scope ?? "—"],
                            ["Travel", t.travel_mode ? `${t.travel_mode}, ${num(t.distance_km)} km` : "—"],
                            ["Seats", t.seats_purchased ? `${num(t.seats_used)} used of ${num(t.seats_purchased)}` : "—"]]
                            .map(([k, v]) => (
                              <div key={k}><dt className="label-caps text-[10px]">{k}</dt><dd className="num mt-0.5">{v}</dd></div>
                            ))}
                        </dl>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          {data && data.total === 0 && (
            <div className="p-4"><EmptyState title="No transactions found" body="Try a different search term or clear the filters." testId="transactions-empty" /></div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              Rows per page
              <Select value={String(pageSize)} onValueChange={(v: string) => { setPageSize(Number(v)); setPage(1); }}>
                <SelectTrigger size="sm" className="h-7 w-[72px] border-line text-xs" data-testid="transactions-page-size"><SelectValue /></SelectTrigger>
                <SelectContent>{[25, 50, 100, 200].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <span className="num text-muted-foreground" data-testid="transactions-page-indicator">Page {data?.page ?? page} of {num(data?.pages ?? 1)}</span>
              <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page" data-testid="transactions-pagination-prev"><ChevronLeft className="size-4" /></Button>
              <Button variant="outline" size="icon-sm" disabled={!data || page >= data.pages} onClick={() => setPage((p) => p + 1)}
                aria-label="Next page" data-testid="transactions-pagination-next"><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
