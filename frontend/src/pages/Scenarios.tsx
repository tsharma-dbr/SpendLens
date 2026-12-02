import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, FileSignature, Loader2, ShieldAlert } from "lucide-react";
import { ErrorState, PageHeader, Panel, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, apiPost } from "@/lib/api";
import { useActiveId } from "@/lib/hooks";
import { carbon, errorMessage, money, num } from "@/lib/format";
import type { OptionResult, Recommendation, ScenarioOptionDef, ScenarioResult, ScenarioTemplate } from "@/lib/types";
import { cn } from "@/lib/utils";

type Params = Record<string, number>;
const defaults = (o: ScenarioOptionDef): Params => Object.fromEntries(o.params.map((p) => [p.key, p.default]));
const fmtParam = (v: number, unit: string) => (unit === "$" ? money(v) : `${num(v, 1)}${unit}`);

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function Sensitivity({ r }: { r: OptionResult }) {
  const lo = Math.min(r.worst, 0);
  const hi = Math.max(r.best, 1);
  const span = hi - lo || 1;
  const pos = (x: number) => `${((x - lo) / span) * 100}%`;
  return (
    <div data-testid="scenario-sensitivity">
      <div className="relative mt-2 h-2 rounded-full bg-muted">
        <div className="absolute inset-y-0 rounded-full bg-gradient-to-r from-amber-500/70 via-emerald-500/80 to-lime-400/80"
          style={{ left: pos(r.worst), width: `calc(${pos(r.best)} - ${pos(r.worst)})` }} />
        <div className="absolute -top-1 h-4 w-0.5 bg-white" style={{ left: pos(r.expected) }} />
      </div>
      <div className="num mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>Worst {money(r.worst, true)}</span><span className="text-foreground">Expected {money(r.expected, true)}</span><span>Best {money(r.best, true)}</span>
      </div>
    </div>
  );
}

function OptionColumn({ def, params, setParams, result, recommended, letter }: {
  def: ScenarioOptionDef; params: Params; setParams: (p: Params) => void; result?: OptionResult; recommended: boolean; letter: "a" | "b";
}) {
  return (
    <Panel className={cn("relative transition-[border-color] duration-300", recommended && "border-emerald-500/50")} testId={`scenario-option-${letter}`}>
      {recommended && (
        <span className="absolute -top-2.5 right-4 flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#022C22]"
          data-testid={`scenario-recommended-${letter}`}>
          <Award className="size-3" /> Recommended
        </span>
      )}
      <p className="label-caps">Option {letter.toUpperCase()}</p>
      <h3 className="mt-1 text-lg font-semibold tracking-tight">{def.name}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{def.description}</p>

      <div className="mt-5 space-y-5">
        {def.params.map((p) => (
          <div key={p.key}>
            <div className="mb-2 flex justify-between text-xs">
              <span>{p.label}</span>
              <span className="num text-emerald-glow" data-testid={`scenario-param-value-${letter}-${p.key}`}>{fmtParam(params[p.key] ?? p.default, p.unit)}</span>
            </div>
            <Slider
              value={[params[p.key] ?? p.default]} min={p.min} max={p.max} step={p.step}
              onValueChange={(v) => setParams({ ...params, [p.key]: Array.isArray(v) ? v[0] : (v as number) })}
              aria-label={p.label} data-testid={`scenario-slider-${letter}-${p.key}`}
            />
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {result ? (
          [["Annual savings", money(result.annual_savings), result.annual_savings < 0 ? "text-amber-300" : "text-foreground", "savings"],
            ["CO₂ reduction / yr", carbon(result.carbon_reduction_kg), "text-emerald-300", "carbon"],
            ["Implementation", money(result.implementation_cost), "text-foreground", "cost"],
            ["Payback", result.payback_months === null ? "No cash payback" : `${num(result.payback_months, 1)} months`, "text-foreground", "payback"],
            ["3-year net", money(result.net_3yr), result.net_3yr < 0 ? "text-red-300" : "text-foreground", "net"],
            ["Decision score", num(result.score), "text-sky-200", "score"]].map(([label, value, tone, key]) => (
            <div key={key} className="rounded-md border border-line bg-panel-2 p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
              <p className={cn("num mt-1 text-[15px] font-semibold", tone)} data-testid={`scenario-result-${letter}-${key}`}>{value}</p>
            </div>
          ))
        ) : Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16" />)}
      </div>
      {result && <div className="mt-4"><p className="label-caps text-[10px]">Sensitivity (annual savings)</p><Sensitivity r={result} /></div>}
      <div className="mt-5">
        <p className="label-caps flex items-center gap-1 text-[10px]"><ShieldAlert className="size-3" /> Key risks</p>
        <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">{def.risks.map((r) => <li key={r}>• {r}</li>)}</ul>
      </div>
      <p className="num mt-4 rounded border border-line bg-[#0B0F12] p-2 text-[11px] leading-relaxed text-sky-200/90">{def.formula}</p>
    </Panel>
  );
}

export default function Scenarios() {
  const activeId = useActiveId();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const templates = useQuery({
    queryKey: ["scenarios", activeId],
    queryFn: () => apiGet<ScenarioTemplate[]>("/scenarios"),
    enabled: !!activeId,
  });
  const tid = search.get("t") ?? "saas";
  const tpl = templates.data?.find((t) => t.id === tid) ?? templates.data?.[0];
  const [paramsA, setParamsA] = useState<Params>({});
  const [paramsB, setParamsB] = useState<Params>({});
  const tplId = tpl?.id;
  useEffect(() => {
    // reset sliders only when the chosen scenario changes, not on background refetches
    if (tpl) { setParamsA(defaults(tpl.option_a)); setParamsB(defaults(tpl.option_b)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplId]);

  const body = useMemo(() => ({ template_id: tpl?.id ?? "", params_a: paramsA, params_b: paramsB }), [tpl, paramsA, paramsB]);
  const debounced = useDebounced(body);
  const result = useQuery({
    queryKey: ["scenario-result", activeId, debounced],
    queryFn: () => apiPost<ScenarioResult>("/scenarios/compute", debounced),
    enabled: !!activeId && !!debounced.template_id && Object.keys(debounced.params_a).length > 0,
    placeholderData: keepPreviousData,
  });
  const r = result.data?.template_id === tpl?.id ? result.data : undefined;

  const draft = useMutation({
    mutationFn: (option: "a" | "b") => apiPost<Recommendation>("/recommendations/draft", { ...body, option }),
    onSuccess: (rec) => {
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["audit"] });
      toast.success(rec.ai_generated ? "AI drafted the business case — review it now" : "Drafted with template (AI unavailable)");
      navigate("/decisions");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div>
      <PageHeader eyebrow="Scenario simulator" title="Two ways to fix it, side by side"
        description="Pick an issue, adjust the assumptions and compare savings, carbon impact, payback and risk. Results recalculate instantly with deterministic formulas." />
      {templates.isError ? (
        <ErrorState message={errorMessage(templates.error)} onRetry={() => templates.refetch()} testId="scenarios-error" />
      ) : !tpl ? (
        <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-[560px]" /><Skeleton className="h-[560px]" /></div>
      ) : (
        <>
          <Tabs value={tpl.id} onValueChange={(v) => setSearch({ t: String(v) })}>
            <TabsList className="mb-5 flex-wrap" data-testid="scenario-template-tabs">
              {templates.data?.map((t) => <TabsTrigger key={t.id} value={t.id} data-testid={`scenario-tab-${t.id}`}>{t.title}</TabsTrigger>)}
            </TabsList>
          </Tabs>
          <div className="mb-5 grid gap-3 md:grid-cols-4" data-testid="scenario-baseline">
            <div className="panel p-4 md:col-span-2">
              <p className="label-caps">Observation</p>
              <p className="mt-1 text-sm">{tpl.issue}</p>
              <p className="mt-1 text-xs text-muted-foreground">Baseline: {tpl.baseline.label} · {num(tpl.baseline.count)} transactions</p>
            </div>
            <div className="panel p-4"><p className="label-caps">Baseline spend</p><p className="num mt-1 text-xl font-semibold" data-testid="scenario-baseline-spend">{money(tpl.baseline.spend)}</p></div>
            <div className="panel p-4"><p className="label-caps">Baseline carbon</p><p className="num mt-1 text-xl font-semibold text-emerald-300">{carbon(tpl.baseline.co2e_kg)}</p></div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <OptionColumn def={tpl.option_a} params={paramsA} setParams={setParamsA} result={r?.a} recommended={r?.recommended === "a"} letter="a" />
            <OptionColumn def={tpl.option_b} params={paramsB} setParams={setParamsB} result={r?.b} recommended={r?.recommended === "b"} letter="b" />
          </div>
          <div className="mt-5 flex flex-col gap-4 rounded-lg border border-line bg-panel p-5 md:flex-row md:items-center">
            <div className="flex-1">
              <p className="label-caps">How the recommendation is chosen</p>
              <p className="num mt-1 text-xs text-sky-200/90" data-testid="scenario-score-formula">{r?.score_formula ?? "…"}</p>
              {result.isError && <p className="mt-2 text-xs text-red-300">{errorMessage(result.error)}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["a", "b"] as const).map((k) => (
                <Button key={k} variant={r?.recommended === k ? "default" : "outline"} onClick={() => draft.mutate(k)} disabled={draft.isPending || !r}
                  data-testid={`scenario-draft-${k}-btn`}>
                  {draft.isPending && draft.variables === k ? <Loader2 className="size-4 animate-spin" /> : <FileSignature className="size-4" />}
                  Draft with option {k.toUpperCase()}
                  {r?.recommended === k && <Badge className="ml-1 bg-[#022C22] text-emerald-200">best</Badge>}
                </Button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
