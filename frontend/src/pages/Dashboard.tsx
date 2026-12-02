import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ArrowRight } from "lucide-react";
import FilterBar from "@/components/FilterBar";
import { ChartTooltip, EmptyState, ErrorState, KpiCard, PageHeader, Panel, Skeleton } from "@/components/common";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { useActiveId } from "@/lib/hooks";
import { CHART, carbon, errorMessage, money, num, pct } from "@/lib/format";
import type { Dashboard as DashboardData } from "@/lib/types";

const axis = { stroke: "#64748B", fontSize: 11, tickLine: false, axisLine: false } as const;

export default function Dashboard() {
  const activeId = useActiveId();
  const { query } = useFilters();
  const q = useQuery({
    queryKey: ["dashboard", activeId, query],
    queryFn: () => apiGet<DashboardData>(`/dashboard${query ? `?${query}` : ""}`),
    enabled: !!activeId,
    placeholderData: (prev) => prev,
  });
  const d = q.isError ? undefined : q.data;

  return (
    <div>
      <PageHeader
        eyebrow="Executive dashboard"
        title="Where the money — and the carbon — goes"
        description="Live KPIs computed from every transaction in the active dataset. Filter by date, category, department or vendor."
        actions={
          <Link to="/anomalies" className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="dashboard-go-anomalies">
            Review anomalies <ArrowRight className="size-3.5" />
          </Link>
        }
      />
      <FilterBar />

      {q.isError && <div className="mb-5"><ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} testId="dashboard-error" /></div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="kpi-grid">
        {d ? (
          <>
            <KpiCard testId="kpi-total-spend" label="Total spend" value={money(d.total_spend, true)}
              sub={<>{num(d.transaction_count)} transactions · {d.vendor_count} vendors</>} />
            <KpiCard testId="kpi-latest-month" label={`Latest month ${d.latest_month ?? ""}`} value={money(d.latest_month_spend, true)}
              delta={d.mom_change_pct} sub="Month-over-month change" delay={40} />
            <KpiCard testId="kpi-total-carbon" tone="carbon" label="Carbon footprint" value={carbon(d.total_co2e_kg)}
              sub="kg CO₂e, scopes 1–3" delay={80} />
            <KpiCard testId="kpi-carbon-intensity" tone="carbon" label="Carbon intensity" value={`${num(d.carbon_intensity_per_1k, 1)}`}
              sub="kg CO₂e per $1k spent" delay={120} />
            <KpiCard testId="kpi-at-stake" tone="risk" label="Money at stake" value={money(d.amount_at_stake, true)}
              sub={<>{d.open_anomalies} anomalies · {d.high_risk_anomalies} high/critical</>} delay={160} />
            <KpiCard testId="kpi-cost-per-employee" label="Cost per employee" value={money(d.cost_per_employee, true)}
              sub={<>{money(d.monthly_cost_per_employee)}/month · {num(d.employees)} staff</>} delay={200} />
          </>
        ) : (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[108px]" />)
        )}
      </div>

      {d && d.transaction_count === 0 ? (
        <div className="mt-5"><EmptyState title="No transactions match these filters" body="Widen the date range or clear a filter to see results." testId="dashboard-empty" /></div>
      ) : (
        <div className="mt-5 grid gap-4 xl:grid-cols-3">
          <Panel title="Monthly spend vs carbon" subtitle="Bars: spend (USD) · Line: carbon (t CO₂e)" className="xl:col-span-2" testId="chart-monthly">
            <div className="h-[300px]">
              {d ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={d.by_month.map((m) => ({ ...m, co2t: m.co2e_kg / 1000 }))}>
                    <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" {...axis} />
                    <YAxis yAxisId="l" {...axis} tickFormatter={(v: number) => money(v, true)} width={64} />
                    <YAxis yAxisId="r" orientation="right" {...axis} tickFormatter={(v: number) => `${num(v)}t`} width={48} />
                    <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }}
                      content={<ChartTooltip format={(n, v) => (n === "Carbon" ? `${num(v, 1)} t` : money(v))} />} />
                    <Bar yAxisId="l" dataKey="spend" name="Spend" fill={CHART.spend} radius={[3, 3, 0, 0]} maxBarSize={28} />
                    <Line yAxisId="r" dataKey="co2t" name="Carbon" stroke={CHART.carbon} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <Skeleton className="h-full" />}
            </div>
          </Panel>

          <Panel title="Spend by category" subtitle="Share of total spend" testId="chart-category">
            <div className="h-[300px]">
              {d ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={d.by_category} dataKey="spend" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none">
                      {d.by_category.map((c, i) => <Cell key={c.name} fill={CHART.palette[i % CHART.palette.length]} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip format={(_, v) => money(v)} />} />
                  </PieChart>
                </ResponsiveContainer>
              ) : <Skeleton className="h-full" />}
            </div>
            {d && (
              <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs" data-testid="category-legend">
                {d.by_category.slice(0, 10).map((c, i) => (
                  <li key={c.name} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: CHART.palette[i % CHART.palette.length] }} />
                    <span className="truncate text-muted-foreground">{c.name}</span>
                    <span className="num ml-auto">{c.share.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Vendor Pareto" subtitle="Top 25 vendors with cumulative share of spend" className="xl:col-span-2" testId="chart-pareto">
            <div className="h-[280px]">
              {d ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={d.top_vendors}>
                    <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" {...axis} interval={0} angle={-35} textAnchor="end" height={70} fontSize={10} />
                    <YAxis yAxisId="l" {...axis} tickFormatter={(v: number) => money(v, true)} width={64} />
                    <YAxis yAxisId="r" orientation="right" {...axis} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} width={40} />
                    <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }}
                      content={<ChartTooltip format={(n, v) => (n === "Cumulative" ? `${v.toFixed(1)}%` : money(v))} />} />
                    <Bar yAxisId="l" dataKey="spend" name="Spend" fill={CHART.spend2} radius={[3, 3, 0, 0]} maxBarSize={22} />
                    <Line yAxisId="r" dataKey="cumulative_share" name="Cumulative" stroke={CHART.amber} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <Skeleton className="h-full" />}
            </div>
          </Panel>

          <Panel title="Carbon by scope" subtitle="kg CO₂e · Scope 1 fuel, Scope 2 electricity, Scope 3 supply chain" testId="chart-scope">
            <div className="space-y-4">
              {d ? d.by_scope.map((s) => {
                const share = d.total_co2e_kg ? (s.co2e_kg / d.total_co2e_kg) * 100 : 0;
                return (
                  <div key={s.name} data-testid={`scope-row-${s.name.replace(" ", "-").toLowerCase()}`}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span>{s.name}</span>
                      <span className="num text-muted-foreground">{carbon(s.co2e_kg)} · {share.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-lime-400 transition-[width] duration-500" style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              }) : <Skeleton className="h-32" />}
            </div>
            {d && (
              <div className="mt-6 rounded-md border border-line bg-panel-2 p-3 text-xs text-muted-foreground">
                <span className="label-caps">Savings delivery</span>
                <p className="mt-1"><span className="num text-foreground">{money(d.savings_achieved)}</span> achieved of
                  <span className="num text-foreground"> {money(d.savings_target)}</span> approved target</p>
              </div>
            )}
          </Panel>

          <Panel title="Spend by department" testId="chart-department" className="xl:col-span-2">
            <div className="h-[260px]">
              {d ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.by_department} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" {...axis} tickFormatter={(v: number) => money(v, true)} />
                    <YAxis type="category" dataKey="name" {...axis} width={90} />
                    <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={<ChartTooltip format={(_, v) => money(v)} />} />
                    <Bar dataKey="spend" name="Spend" fill={CHART.spend} radius={[0, 3, 3, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <Skeleton className="h-full" />}
            </div>
          </Panel>

          <Panel title="Top vendors" subtitle="Spend, carbon and share" testId="top-vendors-panel">
            <div className="space-y-2">
              {d ? d.top_vendors.slice(0, 8).map((v) => (
                <div key={v.name} className="flex items-center justify-between gap-2 border-b border-line/60 pb-2 text-xs last:border-0">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{v.name}</p>
                    <p className="text-[11px] text-muted-foreground">{v.category} · {carbon(v.co2e_kg)}</p>
                  </div>
                  <div className="text-right">
                    <p className="num">{money(v.spend, true)}</p>
                    <p className="num text-[11px] text-muted-foreground">{pct(v.share, false)}</p>
                  </div>
                </div>
              )) : <Skeleton className="h-40" />}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
