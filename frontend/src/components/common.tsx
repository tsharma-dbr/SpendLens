import type { ReactNode } from "react";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow: string; title: string; description?: string; actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between animate-rise">
      <div className="max-w-3xl">
        <p className="label-caps text-emerald-glow" data-testid="page-eyebrow">{eyebrow}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-[32px]" data-testid="page-title">{title}</h1>
        {description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function KpiCard({ label, value, sub, tone = "spend", delta, testId, delay = 0 }: {
  label: string; value: string; sub?: ReactNode; tone?: "spend" | "carbon" | "risk" | "savings";
  delta?: number | null; testId: string; delay?: number;
}) {
  const tones = {
    spend: "bg-[#111820] border-[#1E293B] before:bg-[#60A5FA]",
    carbon: "bg-[#0D1E18] border-[#153E2E] before:bg-[#34D399]",
    risk: "bg-[#1A1214] border-[#3B1D22] before:bg-[#F87171]",
    savings: "bg-[#12160F] border-[#2A3A1A] before:bg-[#A3E635]",
  };
  return (
    <div
      data-testid={testId}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "relative overflow-hidden rounded-lg border p-4 animate-rise transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-emerald-500/30",
        "before:absolute before:inset-x-0 before:top-0 before:h-px before:opacity-70",
        tones[tone],
      )}
    >
      <p className="label-caps">{label}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="num whitespace-nowrap text-[22px] font-semibold text-foreground 2xl:text-[26px]" data-testid={`${testId}-value`}>{value}</span>
        {delta !== undefined && delta !== null && (
          <span
            className={cn("num whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium",
              delta > 0 ? "bg-red-500/10 text-red-300" : "bg-emerald-500/10 text-emerald-300")}
            data-testid={`${testId}-delta`}
          >
            {delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>
      {sub && <div className="mt-1.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function Panel({ title, subtitle, actions, children, className, testId }: {
  title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string; testId?: string;
}) {
  return (
    <section className={cn("panel p-4 md:p-5 animate-rise", className)} data-testid={testId}>
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4 w-full", className)} />;
}

export function EmptyState({ title, body, action, testId = "empty-state" }: {
  title: string; body?: string; action?: ReactNode; testId?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line bg-panel/50 p-8" data-testid={testId}>
      <Inbox className="size-6 text-muted-foreground" />
      <div>
        <p className="font-semibold">{title}</p>
        {body && <p className="mt-1 max-w-lg text-sm text-muted-foreground">{body}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry, testId = "error-state" }: {
  message: string; onRetry?: () => void; testId?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-red-900/50 bg-[#1A1214] p-6" data-testid={testId}>
      <AlertTriangle className="size-5 text-red-300" />
      <p className="text-sm text-red-100">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} data-testid={`${testId}-retry`}>
          <RefreshCw className="size-3.5" /> Retry
        </Button>
      )}
    </div>
  );
}

export function ChartTooltip({ active, payload, label, format }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string;
  format: (name: string, value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-[#0B0F12]/90 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="num ml-auto">{format(p.name ?? "", Number(p.value ?? 0))}</span>
        </p>
      ))}
    </div>
  );
}
