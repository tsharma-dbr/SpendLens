import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, ChevronDown, FileSignature, Loader2, RefreshCw, Scale } from "lucide-react";
import { EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/common";
import RichText from "@/components/RichText";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, apiPost } from "@/lib/api";
import { useActiveId } from "@/lib/hooks";
import { SEVERITY_STYLES, carbon, errorMessage, money } from "@/lib/format";
import type { Anomaly, Recommendation } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: Record<string, string> = {
  all: "All findings",
  vendor_spike: "Vendor spikes",
  duplicate_payment: "Duplicate payments",
  unused_seats: "Unused SaaS seats",
  policy_breach: "Policy breaches",
};

export function scenarioFor(a: Anomaly): string {
  if (a.type === "unused_seats" || a.category === "SaaS") return "saas";
  if (a.type === "policy_breach" || a.category === "Travel") return "travel";
  if (a.category === "Energy") return "energy";
  if (a.category === "Logistics") return "logistics";
  return "cloud";
}

function AnomalyCard({ a }: { a: Anomaly }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const activeId = useActiveId();
  const [open, setOpen] = useState(false);
  const explain = useMutation({
    mutationFn: () => apiPost<Anomaly>(`/anomalies/${a.id}/explain`),
    onSuccess: (res) => {
      qc.setQueryData<Anomaly[]>(["anomalies", activeId], (old) => old?.map((x) => (x.id === res.id ? res : x)));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const draft = useMutation({
    mutationFn: () => apiPost<Recommendation>("/recommendations/draft", { anomaly_id: a.id }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["audit"] });
      toast.success(r.ai_generated ? "AI drafted a recommendation for review" : "Recommendation drafted (AI unavailable — template used)", {
        action: { label: "Review", onClick: () => navigate("/decisions") },
      });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <article id={a.id} className="panel scroll-mt-20 p-5 animate-rise transition-[border-color] duration-200 hover:border-emerald-500/20" data-testid={`anomaly-card-${a.id}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest", SEVERITY_STYLES[a.severity])}
          data-testid="anomaly-severity">{a.severity}</span>
        <Badge variant="outline" className="border-line text-[11px]">{TYPES[a.type] ?? a.type}</Badge>
        <div className="ml-auto text-right">
          <p className="num text-xl font-semibold text-red-200" data-testid="anomaly-at-stake">{money(a.amount_at_stake)}</p>
          <p className="text-[11px] text-muted-foreground">at stake · <span className="text-emerald-300">{carbon(a.co2e_kg)} CO₂e</span></p>
        </div>
      </div>
      <h3 className="mt-3 text-base font-semibold leading-snug" data-testid="anomaly-title">{a.title}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{a.vendor} · {a.category}</p>

      <div className="mt-4 rounded-md border border-line bg-[#0B0F12] p-3" data-testid="anomaly-formula">
        <p className="label-caps text-[10px]">Formula</p>
        <p className="num mt-1 text-[12px] leading-relaxed text-sky-200">{a.formula}</p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 md:grid-cols-3">
          {Object.entries(a.inputs).map(([k, v]) => (
            <div key={k}>
              <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">{k.replaceAll("_", " ")}</dt>
              <dd className="num text-xs">{String(v)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <button type="button" onClick={() => setOpen(!open)} className="mt-3 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        data-testid="anomaly-evidence-toggle">
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /> Evidence ({a.evidence.length})
      </button>
      {open && (
        <ul className="num mt-2 space-y-1 text-[11px] text-muted-foreground" data-testid="anomaly-evidence">
          {a.evidence.map((e, i) => <li key={i} className="break-all">• {e}</li>)}
        </ul>
      )}

      {a.ai_explanation && (
        <div className="mt-4 rounded-md border border-indigo-500/30 bg-[#1E1B4B]/40 p-3" data-testid="anomaly-ai-explanation">
          <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-indigo-200">
            <Bot className="size-3" /> AI explanation · grounded in the figures above
          </p>
          <div className="text-indigo-50/90"><RichText text={a.ai_explanation} /></div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {!a.ai_explanation && (
          <Button size="sm" variant="outline" onClick={() => explain.mutate()} disabled={explain.isPending} data-testid="anomaly-explain-btn">
            {explain.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Bot className="size-3.5" />}
            {explain.isPending ? "Explaining…" : "Explain with AI"}
          </Button>
        )}
        <Link to={`/scenarios?t=${scenarioFor(a)}`} className={buttonVariants({ size: "sm", variant: "outline" })} data-testid="anomaly-compare-btn">
          <Scale className="size-3.5" /> Compare 2 options
        </Link>
        <Button size="sm" onClick={() => draft.mutate()} disabled={draft.isPending} data-testid="anomaly-send-to-recommendations-btn">
          {draft.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <FileSignature className="size-3.5" />}
          {draft.isPending ? "Drafting…" : "Draft recommendation"}
        </Button>
      </div>
    </article>
  );
}

export default function Anomalies() {
  const activeId = useActiveId();
  const qc = useQueryClient();
  const location = useLocation();
  const [type, setType] = useState("all");
  const q = useQuery({
    queryKey: ["anomalies", activeId],
    queryFn: () => apiGet<Anomaly[]>("/anomalies"),
    enabled: !!activeId,
  });
  const recompute = useMutation({
    mutationFn: () => apiPost<Anomaly[]>("/anomalies/recompute"),
    onSuccess: (res) => {
      qc.setQueryData(["anomalies", activeId], res);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Detection re-run: ${res.length} findings`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const list = useMemo(() => (q.data ?? []).filter((a) => type === "all" || a.type === type), [q.data, type]);
  const total = list.reduce((s, a) => s + a.amount_at_stake, 0);

  useEffect(() => {
    if (location.hash && q.data) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [location.hash, q.data]);

  return (
    <div>
      <PageHeader eyebrow="Anomaly radar" title="Unusual spend, with the maths shown"
        description="Each finding shows the exact formula and numbers behind it, its severity and the money at stake. AI can explain it — the figures never change."
        actions={
          <Button variant="outline" size="sm" onClick={() => recompute.mutate()} disabled={recompute.isPending || !activeId} data-testid="anomalies-recompute-btn">
            <RefreshCw className={cn("size-3.5", recompute.isPending && "animate-spin")} /> Re-run detection
          </Button>
        } />
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Tabs value={type} onValueChange={(v) => setType(String(v))}>
          <TabsList className="flex-wrap" data-testid="anomaly-type-tabs">
            {Object.entries(TYPES).map(([k, label]) => (
              <TabsTrigger key={k} value={k} data-testid={`anomaly-tab-${k}`}>{label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {q.data && (
          <p className="text-xs text-muted-foreground" data-testid="anomalies-summary">
            <span className="num text-foreground">{list.length}</span> findings · <span className="num text-red-200">{money(total)}</span> at stake
          </p>
        )}
      </div>
      {q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} testId="anomalies-error" />
      ) : !q.data ? (
        <div className="grid gap-4 xl:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-72" />)}</div>
      ) : list.length === 0 ? (
        <EmptyState title="No findings in this view" body="Nothing unusual was detected for this type. Try another tab or upload new data." testId="anomalies-empty" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2" data-testid="anomaly-list">
          {list.map((a) => <AnomalyCard key={a.id} a={a} />)}
        </div>
      )}
    </div>
  );
}
