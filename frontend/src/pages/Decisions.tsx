import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Check, Pencil, UserCheck, X } from "lucide-react";
import { EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { carbon, dateTime, errorMessage, money } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import type { AuditEntry, RecStage, Recommendation, RecommendationEdit } from "@/lib/types";
import { cn } from "@/lib/utils";

const STAGES: { key: RecStage; label: string }[] = [
  { key: "planned", label: "Planned" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
];

function useReviewer() {
  const { data: me } = useMe();
  const [name, setName] = useState(() => localStorage.getItem("spendlens-reviewer") ?? "");
  // default the reviewer to the signed-in person's name
  useEffect(() => { if (!name && me?.name) setName(me.name); }, [me, name]);
  useEffect(() => { if (name) localStorage.setItem("spendlens-reviewer", name); }, [name]);
  return [name, setName] as const;
}

function useRecMutations() {
  const qc = useQueryClient();
  const done = (msg: string) => () => {
    qc.invalidateQueries({ queryKey: ["recommendations"] });
    qc.invalidateQueries({ queryKey: ["audit"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    toast.success(msg);
  };
  const onError = (e: unknown) => toast.error(errorMessage(e));
  return {
    decide: useMutation({
      mutationFn: (v: { id: string; action: "approve" | "reject"; reviewer: string; note: string }) =>
        apiPost<Recommendation>(`/recommendations/${v.id}/decision`, v),
      onSuccess: (r) => done(r.status === "approved" ? "Approved — moved to the action tracker" : "Recommendation rejected")(),
      onError,
    }),
    edit: useMutation({
      mutationFn: (v: { id: string; body: RecommendationEdit }) => apiPut<Recommendation>(`/recommendations/${v.id}`, v.body),
      onSuccess: done("Edits saved — now labelled human-edited"),
      onError,
    }),
    progress: useMutation({
      mutationFn: (v: { id: string; stage: RecStage; achieved_savings: number; actor: string }) =>
        apiPatch<Recommendation>(`/recommendations/${v.id}/progress`, v),
      onSuccess: done("Progress updated"),
      onError,
    }),
  };
}

function AuthorBadge({ r }: { r: Recommendation }) {
  return r.label === "human_edited" ? (
    <Badge className="bg-[#064E3B] text-[#A7F3D0]" data-testid="badge-human-edited"><UserCheck className="size-3" /> Human-edited</Badge>
  ) : (
    <Badge className="bg-[#1E1B4B] text-[#C7D2FE]" data-testid="badge-ai-drafted"><Bot className="size-3" /> {r.ai_generated ? "AI-drafted" : "Template draft"}</Badge>
  );
}

function EditDialog({ rec, onClose, editor }: { rec: Recommendation | null; onClose: () => void; editor: string }) {
  const { edit } = useRecMutations();
  const [form, setForm] = useState<RecommendationEdit | null>(null);
  useEffect(() => {
    if (rec) setForm({ title: rec.title, summary: rec.summary, business_case: rec.business_case, roadmap: { ...rec.roadmap },
      target_savings: rec.target_savings, editor });
  }, [rec, editor]);
  if (!rec || !form) return null;
  const set = <K extends keyof RecommendationEdit>(k: K, v: RecommendationEdit[K]) => setForm({ ...form, [k]: v });
  return (
    <Dialog open={!!rec} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="decision-edit-dialog">
        <DialogHeader><DialogTitle>Edit recommendation</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label className="mb-1.5">Title</Label><Input value={form.title} onChange={(e) => set("title", e.target.value)} data-testid="edit-title-input" /></div>
          <div><Label className="mb-1.5">Summary</Label><Textarea rows={2} value={form.summary} onChange={(e) => set("summary", e.target.value)} data-testid="edit-summary-input" /></div>
          <div><Label className="mb-1.5">Business case</Label><Textarea rows={6} value={form.business_case} onChange={(e) => set("business_case", e.target.value)} data-testid="edit-business-case-input" /></div>
          {(["day_30", "day_60", "day_90"] as const).map((k) => (
            <div key={k}><Label className="mb-1.5">{k.replace("day_", "")}-day actions</Label>
              <Textarea rows={2} value={form.roadmap[k]} onChange={(e) => set("roadmap", { ...form.roadmap, [k]: e.target.value })} data-testid={`edit-roadmap-${k}`} />
            </div>
          ))}
          <div><Label className="mb-1.5">Target annual savings ($)</Label>
            <Input type="number" min={0} value={form.target_savings} onChange={(e) => set("target_savings", Math.max(0, Number(e.target.value) || 0))} data-testid="edit-target-input" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid="edit-cancel-btn">Cancel</Button>
          <Button disabled={edit.isPending || !form.title.trim()} data-testid="edit-save-btn"
            onClick={() => edit.mutate({ id: rec.id, body: { ...form, editor } }, { onSuccess: onClose })}>Save edits</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReviewCard({ r, reviewer, onEdit }: { r: Recommendation; reviewer: string; onEdit: () => void }) {
  const { decide } = useRecMutations();
  const [note, setNote] = useState("");
  return (
    <article className="panel p-5 animate-rise" data-testid={`recommendation-card-${r.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <AuthorBadge r={r} />
        <Badge variant="outline" className="border-line text-[11px]">From {r.source}: {r.source_ref}</Badge>
        <span className="ml-auto text-[11px] text-muted-foreground">{dateTime(r.created_at)}</span>
      </div>
      <h3 className="mt-3 text-lg font-semibold tracking-tight" data-testid="recommendation-title">{r.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{r.summary}</p>
      <div className="mt-3 flex gap-6">
        <div><p className="label-caps text-[10px]">Target savings</p><p className="num text-lg font-semibold">{money(r.target_savings)}</p></div>
        <div><p className="label-caps text-[10px]">CO₂ reduction</p><p className="num text-lg font-semibold text-emerald-300">{carbon(r.carbon_reduction_kg)}</p></div>
      </div>
      <details className="group mt-3">
        <summary className="cursor-pointer text-xs text-emerald-glow" data-testid="recommendation-expand">Business case & 30-60-90 roadmap</summary>
        <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85">{r.business_case}</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {(["day_30", "day_60", "day_90"] as const).map((k) => (
            <div key={k} className="rounded-md border border-line bg-panel-2 p-3">
              <p className="label-caps text-[10px] text-emerald-glow">{k.replace("day_", "")} days</p>
              <p className="mt-1 text-xs leading-relaxed">{r.roadmap[k]}</p>
            </div>
          ))}
        </div>
      </details>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional review note" className="mt-4 h-8 border-line text-xs" data-testid="decision-note-input" />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "approve", reviewer, note })} data-testid="decision-approve-btn">
          <Check className="size-3.5" /> Approve
        </Button>
        <Button size="sm" variant="outline" onClick={onEdit} data-testid="decision-edit-btn"><Pencil className="size-3.5" /> Edit</Button>
        <Button size="sm" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "reject", reviewer, note })} data-testid="decision-reject-btn">
          <X className="size-3.5" /> Reject
        </Button>
      </div>
    </article>
  );
}

function TrackerCard({ r, reviewer }: { r: Recommendation; reviewer: string }) {
  const { progress } = useRecMutations();
  const [achieved, setAchieved] = useState(String(r.achieved_savings));
  useEffect(() => setAchieved(String(r.achieved_savings)), [r.achieved_savings]);
  const ratio = r.target_savings ? Math.min(100, (r.achieved_savings / r.target_savings) * 100) : 0;
  const save = (stage: RecStage) => progress.mutate({ id: r.id, stage, achieved_savings: Math.max(0, Number(achieved) || 0), actor: reviewer });
  return (
    <div className="rounded-md border border-line bg-panel-2 p-3 animate-rise" data-testid={`tracker-card-${r.id}`}>
      <div className="flex items-center gap-1.5">
        <Badge className="bg-[#064E3B] text-[#A7F3D0] text-[10px]">Human-approved</Badge>
        {r.label === "human_edited" && <Badge variant="outline" className="border-line text-[10px]">edited</Badge>}
      </div>
      <p className="mt-2 text-sm font-medium leading-snug">{r.title}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">Approved by {r.reviewer}</p>
      <div className="mt-3">
        <div className="num flex justify-between text-[11px]"><span>{money(r.achieved_savings)}</span><span className="text-muted-foreground">of {money(r.target_savings)}</span></div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${ratio}%` }} data-testid="tracker-progress-bar" />
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Input type="number" min={0} value={achieved} onChange={(e) => setAchieved(e.target.value)} className="h-7 border-line text-xs" aria-label="Savings achieved" data-testid="tracker-achieved-input" />
        <Button size="xs" variant="outline" onClick={() => save(r.stage)} disabled={progress.isPending} data-testid="tracker-save-btn">Save</Button>
      </div>
      <Select value={r.stage} onValueChange={(v: string) => save(v as RecStage)}>
        <SelectTrigger size="sm" className="mt-2 h-7 w-full border-line text-xs" data-testid="tracker-stage-select">
          <SelectValue>{(v) => STAGES.find((s) => s.key === v)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>{STAGES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

export default function Decisions() {
  const [reviewer, setReviewer] = useReviewer();
  const [editing, setEditing] = useState<Recommendation | null>(null);
  const recs = useQuery({ queryKey: ["recommendations"], queryFn: () => apiGet<Recommendation[]>("/recommendations") });
  const audit = useQuery({ queryKey: ["audit"], queryFn: () => apiGet<AuditEntry[]>("/audit") });
  const all = recs.data ?? [];
  const pending = all.filter((r) => r.status === "pending");
  const approved = all.filter((r) => r.status === "approved");
  const rejected = all.filter((r) => r.status === "rejected");
  const target = approved.reduce((s, r) => s + r.target_savings, 0);
  const achieved = approved.reduce((s, r) => s + r.achieved_savings, 0);

  return (
    <div>
      <PageHeader eyebrow="Decisions & actions" title="People decide. Every decision is logged."
        description="Approve, edit or reject each AI draft. Approved actions move through Planned → In progress → Done, with savings achieved tracked against target."
        actions={
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Reviewing as</Label>
            <Input value={reviewer} onChange={(e) => setReviewer(e.target.value || "Reviewer")} className="h-8 w-44 border-line text-xs" data-testid="reviewer-name-input" />
          </div>
        } />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="decisions-summary">
        {[["Awaiting review", String(pending.length)], ["Approved", String(approved.length)],
          ["Savings target", money(target, true)], ["Savings achieved", money(achieved, true)]].map(([l, v]) => (
          <div key={l} className="panel p-4"><p className="label-caps">{l}</p><p className="num mt-1 text-xl font-semibold">{v}</p></div>
        ))}
      </div>
      {recs.isError ? <ErrorState message={errorMessage(recs.error)} onRetry={() => recs.refetch()} testId="decisions-error" /> : (
        <Tabs defaultValue="review">
          <TabsList className="mb-4 flex-wrap" data-testid="decisions-tabs">
            <TabsTrigger value="review" data-testid="decisions-tab-review">Review queue ({pending.length})</TabsTrigger>
            <TabsTrigger value="tracker" data-testid="decisions-tab-tracker">Action tracker ({approved.length})</TabsTrigger>
            <TabsTrigger value="rejected" data-testid="decisions-tab-rejected">Rejected ({rejected.length})</TabsTrigger>
            <TabsTrigger value="audit" data-testid="decisions-tab-audit">Decision history</TabsTrigger>
          </TabsList>
          <TabsContent value="review">
            {!recs.data ? <Skeleton className="h-64" /> : pending.length === 0 ? (
              <EmptyState title="Nothing awaiting review" body="Draft a recommendation from the Scenario Simulator or from any anomaly card." testId="review-empty" />
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">{pending.map((r) => <ReviewCard key={r.id} r={r} reviewer={reviewer} onEdit={() => setEditing(r)} />)}</div>
            )}
          </TabsContent>
          <TabsContent value="tracker">
            <div className="grid gap-4 md:grid-cols-3">
              {STAGES.map((s) => {
                const items = approved.filter((r) => r.stage === s.key);
                return (
                  <div key={s.key} className="panel p-3" data-testid={`decision-kanban-stage-${s.key}`}>
                    <p className="label-caps mb-3 flex items-center justify-between px-1">
                      {s.label}<span className={cn("num rounded bg-muted px-1.5 text-[10px]", s.key === "done" && "text-emerald-300")}>{items.length}</span>
                    </p>
                    <div className="space-y-3">
                      {items.length === 0 && <p className="px-1 py-6 text-center text-xs text-muted-foreground">No actions</p>}
                      {items.map((r) => <TrackerCard key={r.id} r={r} reviewer={reviewer} />)}
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>
          <TabsContent value="rejected">
            {rejected.length === 0 ? <EmptyState title="No rejected recommendations" testId="rejected-empty" /> : (
              <div className="space-y-2">
                {rejected.map((r) => (
                  <div key={r.id} className="panel flex flex-wrap items-center gap-3 p-4" data-testid={`rejected-card-${r.id}`}>
                    <AuthorBadge r={r} />
                    <p className="text-sm font-medium">{r.title}</p>
                    <p className="text-xs text-muted-foreground">by {r.reviewer}{r.review_note ? ` — “${r.review_note}”` : ""}</p>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
          <TabsContent value="audit">
            <div className="panel overflow-hidden">
              <Table data-testid="audit-log-table">
                <TableHeader><TableRow className="border-line">
                  <TableHead>When</TableHead><TableHead>Actor</TableHead><TableHead>Action</TableHead><TableHead>Detail</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {(audit.data ?? []).map((a) => (
                    <TableRow key={a.id} className="border-line" data-testid={`audit-row-${a.id}`}>
                      <TableCell className="num whitespace-nowrap text-xs text-muted-foreground">{dateTime(a.created_at)}</TableCell>
                      <TableCell className="text-xs">{a.actor}</TableCell>
                      <TableCell><Badge variant="outline" className="border-line text-[11px] capitalize">{a.action}</Badge></TableCell>
                      <TableCell className="max-w-[520px] whitespace-normal text-xs">{a.detail}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {audit.data?.length === 0 && <p className="p-6 text-center text-xs text-muted-foreground">No decisions recorded yet.</p>}
            </div>
          </TabsContent>
        </Tabs>
      )}
      <EditDialog rec={editing} onClose={() => setEditing(null)} editor={reviewer} />
    </div>
  );
}
