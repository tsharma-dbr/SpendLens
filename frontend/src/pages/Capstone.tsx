import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Database, FileDown, Package } from "lucide-react";
import { ErrorState, PageHeader, Panel, Skeleton } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiGet, apiUrl } from "@/lib/api";
import { useActiveId } from "@/lib/hooks";
import { errorMessage, money, num } from "@/lib/format";
import type { CapstonePack } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEMO = [
  { step: "Raw data", body: "Upload CSV/Excel or generate 100k rows; versions & cleaning report.", to: "/upload" },
  { step: "Observation", body: "Dashboard KPIs and the Anomaly Radar with formulas and money at stake.", to: "/anomalies" },
  { step: "Two alternatives", body: "Scenario Simulator compares two actions: savings, CO₂, payback, risk.", to: "/scenarios" },
  { step: "Recommendation", body: "AI drafts a business case + 30-60-90 roadmap; a person approves it.", to: "/decisions" },
];

const SHOTS = ["Executive dashboard with filters", "Anomaly card with AI explanation", "Scenario A vs B with sliders",
  "Advisor chat answer with figures used", "Approved action in tracker + audit log", "Upload progress on a 100k-row file"];

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  } catch {
    toast.error("Copy failed — select the text and copy manually.");
  }
}

export default function Capstone() {
  const activeId = useActiveId();
  const q = useQuery({ queryKey: ["capstone", activeId], queryFn: () => apiGet<CapstonePack>("/capstone"), enabled: !!activeId });
  const p = q.isError ? undefined : q.data;
  return (
    <div>
      <PageHeader eyebrow="Capstone submission pack · Topic 6" title="Business Cost & Sustainability Advisor"
        description="Ready-to-paste text for the submission form (each section within 50 words), a Project Overview PDF and the sample dataset."
        actions={
          <>
            <a href="https://raw.githubusercontent.com/tsharma-dbr/SpendLens/refs/heads/capstone/member-access-2026-12-04/submissions/Tridip_Sharma_2414517108_SpendLens_Capstone_Evaluator.zip" download className={buttonVariants({ size: "sm" })} data-testid="capstone-download-pack-btn">
              <Package className="size-3.5" /> Full submission pack (ZIP)
            </a>
            <a href={activeId ? apiUrl("/exports/capstone-overview.pdf") : undefined} download className={cn(buttonVariants({ size: "sm", variant: "outline" }), !activeId && "pointer-events-none opacity-50")} data-testid="capstone-download-pdf-btn">
              <FileDown className="size-3.5" /> Project Overview PDF
            </a>
            <a href={activeId ? apiUrl("/exports/dataset.csv") : undefined} download className={cn(buttonVariants({ size: "sm", variant: "outline" }), !activeId && "pointer-events-none opacity-50")} data-testid="capstone-download-dataset-btn">
              <Database className="size-3.5" /> Sample dataset (CSV)
            </a>
          </>
        } />
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} testId="capstone-error" />}
      <div className="grid gap-4 lg:grid-cols-2">
        {p ? p.sections.map((s, i) => (
          <article key={s.key} className="panel flex flex-col p-5 animate-rise" style={{ animationDelay: `${i * 50}ms` }} data-testid={`capstone-section-${s.key}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="label-caps text-emerald-glow">Section {i + 1}</p>
                <h3 className="mt-1 font-semibold tracking-tight">{s.title}</h3>
              </div>
              <span className={cn("num rounded px-2 py-0.5 text-[11px]", s.words <= 50 ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300")}
                data-testid={`capstone-word-count-${i + 1}`}>
                {s.words <= 50 && <Check className="mr-1 inline size-3" />}{s.words}/50 words
              </span>
            </div>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-foreground/90" data-testid={`capstone-text-${i + 1}`}>{s.text}</p>
            <Button size="sm" variant="outline" className="mt-4 self-start" onClick={() => copy(s.text)} data-testid={`capstone-copy-section-${i + 1}`}>
              <Copy className="size-3.5" /> Copy text
            </Button>
          </article>
        )) : Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-48" />)}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Panel title="Demo path" subtitle="Follow this order when presenting" className="lg:col-span-2" testId="capstone-demo-path">
          <a href={`${import.meta.env.BASE_URL}media/SpendLens_Project_Film.mp4`}
            className={cn(buttonVariants({ size: "sm", variant: "outline" }), "mb-4")}
            data-testid="capstone-executive-film">
            Watch the executive film (40 seconds)
          </a>
          <ol className="grid gap-3 md:grid-cols-4">
            {DEMO.map((d, i) => (
              <li key={d.step}>
                <Link to={d.to} className="block h-full rounded-md border border-line bg-panel-2 p-3 transition-[border-color] hover:border-emerald-500/40" data-testid={`capstone-demo-step-${i + 1}`}>
                  <p className="num text-[11px] text-emerald-glow">0{i + 1}</p>
                  <p className="mt-1 text-sm font-semibold">{d.step}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{d.body}</p>
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Key figures" testId="capstone-stats">
          {p ? (
            <dl className="space-y-2 text-sm">
              {[["Transactions analysed", num(p.stats.transactions)], ["Total spend", money(p.stats.total_spend, true)],
                ["Money at stake", money(p.stats.amount_at_stake, true)], ["Anomalies flagged", num(p.stats.anomalies)],
                ["Carbon footprint", `${num(p.stats.total_co2e_kg / 1000)} t CO₂e`]].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line/60 pb-1.5 last:border-0"><dt className="text-muted-foreground">{k}</dt><dd className="num">{v}</dd></div>
              ))}
            </dl>
          ) : <Skeleton className="h-36" />}
        </Panel>
      </div>
      <Panel title="Screenshot checklist" subtitle="Capture these for the submission form" className="mt-4" testId="capstone-screenshots">
        <ul className="grid gap-2 text-sm md:grid-cols-3">
          {SHOTS.map((s) => <li key={s} className="flex items-center gap-2 text-muted-foreground"><span className="size-1.5 rounded-full bg-emerald-glow" />{s}</li>)}
        </ul>
      </Panel>
    </div>
  );
}
