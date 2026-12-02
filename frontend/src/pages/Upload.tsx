import { useEffect, useRef, useState, type DragEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Database, FileSpreadsheet, Loader2, Sparkles, Trash2, UploadCloud, XCircle } from "lucide-react";
import { PageHeader, Panel } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiDelete, apiPost, apiUpload } from "@/lib/api";
import { useDatasets, useIsAdmin, useJob } from "@/lib/hooks";
import { carbon, dateTime, errorMessage, money, num } from "@/lib/format";
import type { DatasetList, Job } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIZES = ["10000", "50000", "100000", "200000"];

export default function Upload() {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [rows, setRows] = useState("100000");
  const datasets = useDatasets();
  const job = useJob(jobId);
  const j = job.data;
  const finished = j && (j.status === "done" || j.status === "failed");

  const started = (res: Job) => {
    setJobId(res.id);
    qc.invalidateQueries({ queryKey: ["datasets"] });
  };
  const upload = useMutation({
    mutationFn: (f: File) => apiUpload<Job>("/datasets/upload", f),
    onSuccess: (res) => { started(res); toast.info("Upload received — processing in the background"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const sample = useMutation({
    mutationFn: () => apiPost<Job>("/datasets/sample", { rows: Number(rows) }),
    onSuccess: (res) => { started(res); toast.info(`Generating ${num(Number(rows))} synthetic transactions`); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const activate = useMutation({
    mutationFn: (id: string) => apiPost<DatasetList>("/datasets/active", { dataset_id: id }),
    onSuccess: (res) => { qc.setQueryData(["datasets"], res); qc.invalidateQueries(); toast.success("Dataset activated"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const isAdmin = useIsAdmin();
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<DatasetList>(`/datasets/${id}`),
    onSuccess: (res) => { qc.setQueryData(["datasets"], res); qc.invalidateQueries(); toast.success("Dataset deleted"); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|txt|xlsx|xls)$/i.test(f.name)) { toast.error("Please choose a .csv, .xlsx or .xls file."); return; }
    upload.mutate(f);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); };

  const [lastJob, setLastJob] = useState<Job | null>(null);
  useEffect(() => {
    if (!j || !finished) return;
    setLastJob(j);
    setJobId(null);
    if (j.status === "done") {
      qc.invalidateQueries(); // new active dataset: refresh every view
      toast.success(`Dataset ready: ${num(j.rows_ok)} rows loaded${j.rows_bad ? `, ${num(j.rows_bad)} skipped` : ""}`);
    } else {
      qc.invalidateQueries({ queryKey: ["datasets"] });
      toast.error(j.message ?? "Import failed");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [j?.id, j?.status]);
  const shown = j && !finished ? j : lastJob;

  return (
    <div>
      <PageHeader eyebrow="Data upload & versions" title="Bring your own spend data"
        description="Import CSV or Excel with 100k+ rows. Columns are matched automatically, messy values are cleaned, bad rows are reported and skipped — never crashing the upload." />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
            onClick={() => inputRef.current?.click()} role="button" tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
            className={cn("flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-10 text-center transition-[border-color,background-color] duration-200",
              drag ? "border-emerald-400 bg-emerald-500/5" : "border-line bg-panel hover:border-emerald-500/40")}
            data-testid="data-upload-dropzone">
            {upload.isPending ? <Loader2 className="size-8 animate-spin text-emerald-glow" /> : <UploadCloud className="size-8 text-emerald-glow" />}
            <div>
              <p className="font-semibold">{upload.isPending ? "Uploading…" : "Drop a CSV or Excel file, or click to browse"}</p>
              <p className="mt-1 text-xs text-muted-foreground">Needs date, vendor and amount columns. Optional: category, department, description, invoice, seats, travel mode, distance, kWh, CO₂e. Max 200 MB.</p>
            </div>
            <input ref={inputRef} type="file" accept=".csv,.txt,.xlsx,.xls" className="hidden" data-testid="data-upload-input"
              onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>

          {shown && (
            <Panel title={shown.status === "failed" ? "Import failed" : shown.status === "done" ? "Import complete" : "Processing in the background"}
              subtitle={shown.stage} testId="data-upload-job">
              <Progress value={shown.progress} className="[&_[data-slot=progress-indicator]]:bg-emerald-500" data-testid="data-upload-progress" />
              <div className="num mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                <span data-testid="job-progress-pct">{shown.progress}%</span>
                <span>Loaded <span className="text-foreground">{num(shown.rows_ok)}</span> of {num(shown.rows_total)}</span>
                <span>Skipped <span className="text-amber-300">{num(shown.rows_bad)}</span></span>
              </div>
              {shown.status === "failed" && (
                <p className="mt-3 flex items-start gap-2 text-sm text-red-200" data-testid="job-error-message"><XCircle className="mt-0.5 size-4 shrink-0" />{shown.message}</p>
              )}
              {shown.status === "done" && (
                <p className="mt-3 flex items-center gap-2 text-sm text-emerald-200" data-testid="job-success-message"><CheckCircle2 className="size-4" />Dataset is now active across every view.</p>
              )}
              {Object.keys(shown.mapping).length > 0 && (
                <div className="mt-4">
                  <p className="label-caps text-[10px]">Column mapping</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {Object.entries(shown.mapping).map(([k, v]) => <Badge key={k} variant="outline" className="border-line text-[11px]">{v} → {k}</Badge>)}
                  </div>
                </div>
              )}
              {shown.errors.length > 0 && (
                <div className="mt-4" data-testid="job-row-errors">
                  <p className="label-caps text-[10px]">Skipped rows (first {shown.errors.length})</p>
                  <ul className="num mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-amber-200/90 md:grid-cols-3">
                    {shown.errors.map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}
                  </ul>
                </div>
              )}
            </Panel>
          )}
        </div>

        <Panel title="Generate a large sample" subtitle="Synthetic Northwind Group data with planted issues" testId="sample-generator">
          <p className="text-xs leading-relaxed text-muted-foreground">Stress-test the app with up to 200,000 transactions across 24 months: SaaS, cloud, travel, marketing, energy and more — with carbon estimates.</p>
          <Select value={rows} onValueChange={(v: string) => setRows(v)}>
            <SelectTrigger className="mt-4 w-full border-line" data-testid="sample-size-select"><SelectValue>{(v) => `${num(Number(v))} rows`}</SelectValue></SelectTrigger>
            <SelectContent>{SIZES.map((s) => <SelectItem key={s} value={s}>{num(Number(s))} rows</SelectItem>)}</SelectContent>
          </Select>
          <Button className="mt-3 w-full" onClick={() => sample.mutate()} disabled={sample.isPending || (!!j && !finished)} data-testid="btn-generate-100k-sample">
            {sample.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Generate dataset
          </Button>
          <div className="mt-5 rounded-md border border-line bg-panel-2 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground"><FileSpreadsheet className="size-3.5" /> Cleaning rules</p>
            <ul className="mt-1.5 space-y-0.5">
              <li>• Mixed date formats parsed (ISO, US, EU, text)</li>
              <li>• Currency symbols, commas and (negatives) handled</li>
              <li>• Blank category inferred from vendor & description</li>
              <li>• Missing CO₂e estimated with transparent factors</li>
            </ul>
          </div>
        </Panel>
      </div>

      <Panel title="Dataset versions" subtitle="Every upload becomes a version you can switch between" className="mt-5" testId="dataset-versions">
        <Table>
          <TableHeader><TableRow className="border-line">
            <TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Rows</TableHead>
            <TableHead className="text-right">Spend</TableHead><TableHead className="text-right">Carbon</TableHead><TableHead>Period</TableHead><TableHead>Added</TableHead><TableHead />
          </TableRow></TableHeader>
          <TableBody>
            {(datasets.data?.items ?? []).map((d) => {
              const active = datasets.data?.active_id === d.id;
              return (
                <TableRow key={d.id} className="border-line" data-testid={`dataset-row-${d.id}`}>
                  <TableCell className="font-medium"><span className="flex items-center gap-2"><Database className="size-3.5 text-muted-foreground" />{d.name}
                    {active && <Badge className="bg-emerald-500/15 text-emerald-300 text-[10px]">Active</Badge>}</span></TableCell>
                  <TableCell><Badge variant="outline" className={cn("border-line text-[11px]", d.status === "failed" && "text-red-300", d.status === "processing" && "text-amber-300")}>{d.status}</Badge></TableCell>
                  <TableCell className="num text-right text-xs">{num(d.row_count)}</TableCell>
                  <TableCell className="num text-right text-xs">{money(d.total_spend, true)}</TableCell>
                  <TableCell className="num text-right text-xs">{carbon(d.total_co2e_kg)}</TableCell>
                  <TableCell className="num text-xs text-muted-foreground">{d.date_min ? `${d.date_min} → ${d.date_max}` : "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{dateTime(d.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {d.status === "ready" && !active && (
                        <Button size="xs" variant="outline" onClick={() => activate.mutate(d.id)} disabled={activate.isPending} data-testid={`dataset-activate-${d.id}`}>Use</Button>
                      )}
                      {isAdmin && d.status !== "processing" && (
                        <Button size="icon-xs" variant="ghost" aria-label="Delete dataset" disabled={remove.isPending} data-testid={`dataset-delete-${d.id}`}
                          onClick={() => { if (window.confirm(`Delete "${d.name}"? Its transactions are removed permanently.`)) remove.mutate(d.id); }}>
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}
