import { Link } from "react-router-dom";
import { FileDown, FileSpreadsheet, FileText, Lock, Presentation, Printer, Table2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/common";
import { buttonVariants } from "@/components/ui/button";
import { apiUrl } from "@/lib/api";
import { useActiveId, useBilling } from "@/lib/hooks";
import ProUpsell from "@/components/ProUpsell";
import { cn } from "@/lib/utils";

interface Item {
  key: string; title: string; body: string; icon: LucideIcon; path: string; ext: string; print?: boolean; pro?: boolean;
}

const ITEMS: Item[] = [
  { key: "report-pdf", title: "Management report", body: "KPIs, monthly trend, category and vendor breakdowns, every anomaly with its formula, and the recommendation log with authorship.", icon: FileText, path: "/exports/report.pdf", ext: "PDF", print: true, pro: true },
  { key: "deck-pptx", title: "Executive slide deck", body: "Seven slides with native charts: headline KPIs, spend by category, spend vs carbon trend, anomalies, roadmap and method.", icon: Presentation, path: "/exports/deck.pptx", ext: "PPTX", pro: true },
  { key: "workbook-xlsx", title: "KPI & anomaly workbook", body: "Excel workbook with KPIs, monthly series, categories, departments, top vendors, anomalies (with inputs) and recommendations.", icon: FileSpreadsheet, path: "/exports/workbook.xlsx", ext: "XLSX", pro: true },
  { key: "dataset-csv", title: "Full transaction dataset", body: "Streams every transaction of the active dataset with carbon estimates and scope — handles hundreds of thousands of rows.", icon: Table2, path: "/exports/dataset.csv", ext: "CSV" },
];

export default function Exports() {
  const activeId = useActiveId();
  const { data: billing } = useBilling();
  const locked = (it: { pro?: boolean }) => !!it.pro && billing?.is_pro === false && billing.payments_configured;
  return (
    <div>
      <PageHeader eyebrow="Executive exports" title="Board-ready in one click"
        description="Every export is generated on demand from the active dataset, so the numbers always match the dashboard." />
      <ProUpsell feature="The PDF report, slide deck and workbook" />
      <div className="grid gap-4 md:grid-cols-2">
        {ITEMS.map((it, i) => (
          <article key={it.key} className="panel group flex flex-col p-6 animate-rise transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-emerald-500/30"
            style={{ animationDelay: `${i * 50}ms` }} data-testid={`export-card-${it.key}`}>
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-md border border-line bg-panel-2 text-emerald-glow"><it.icon className="size-5" /></span>
              <div>
                <h3 className="font-semibold tracking-tight">{it.title}</h3>
                <p className="num text-[11px] text-muted-foreground">{it.ext}</p>
              </div>
            </div>
            <p className="mt-4 flex-1 text-sm leading-relaxed text-muted-foreground">{it.body}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {locked(it) ? (
                <Link to="/billing" className={cn(buttonVariants({ size: "sm", variant: "outline" }))} data-testid={`export-locked-${it.key}`}>
                  <Lock className="size-3.5" /> Unlock with Pro
                </Link>
              ) : (<>
              <a href={activeId ? apiUrl(it.path) : undefined} download aria-disabled={!activeId}
                className={cn(buttonVariants({ size: "sm" }), !activeId && "pointer-events-none opacity-50")} data-testid={`export-download-${it.key}`}>
                <FileDown className="size-3.5" /> Download {it.ext}
              </a>
              {it.print && (
                <a href={activeId ? apiUrl(it.path) : undefined} target="_blank" rel="noreferrer"
                  className={cn(buttonVariants({ size: "sm", variant: "outline" }), !activeId && "pointer-events-none opacity-50")} data-testid={`export-print-${it.key}`}>
                  <Printer className="size-3.5" /> Open to print
                </a>
              )}
              </>)}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
