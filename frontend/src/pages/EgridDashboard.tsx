import { useState } from "react";
import factors from "@/data/egrid2023.json";
import csvUrl from "@/data/eGRID2023_US_Subregion_CO2e_Factors.csv?url";

const regions = factors.filter((row) => row.code !== "US");
const national = factors.find((row) => row.code === "US")!;
const metric = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const panel = "rounded-xl border border-line bg-panel p-5";
const field = "mt-2 w-full rounded-md border border-line bg-background px-3 py-2 text-sm";
const source = "https://www.epa.gov/system/files/documents/2025-06/summary_tables_rev2.pdf#page=2";

export default function EgridDashboard() {
  const [code, setCode] = useState(national.code);
  const [usage, setUsage] = useState("100");
  const selected = factors.find((row) => row.code === code) ?? national;
  const mwh = Number(usage);
  const tonnes = mwh * (selected.lbPerMwh * 0.45359237 / 1000);
  const valid = usage.trim() !== "" && Number.isFinite(tonnes) && mwh >= 0;
  return (
    <article className="space-y-5" data-testid="egrid-dashboard">
      <header>
        <p className="label-caps text-emerald-glow">Primary dataset · U.S. EPA · 2023</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">eGRID electricity emissions</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Estimate location-based Scope 2 emissions from purchased electricity using annual total output rates for {regions.length} U.S. grid subregions.
        </p>
      </header>
      <section className={panel} aria-labelledby="scenario-title">
        <h2 id="scenario-title" className="text-lg font-semibold">Electricity scenario</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose the grid serving the facility. Use the U.S. average when the subregion is unknown.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm">Grid region
            <select className={field} value={code} onChange={(event) => setCode(event.target.value)}>
              <option value="US">U.S. average</option>
              {regions.map((row) => <option key={row.code} value={row.code}>{row.code} · {row.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Electricity consumed (MWh)
            <input className={field} type="number" min="0" step="any" value={usage} onChange={(event) => setUsage(event.target.value)} aria-invalid={!valid} />
          </label>
        </div>
        <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <div><p className="text-sm text-muted-foreground">Selected output rate</p>
            <p className="mt-1 text-xl font-semibold">{selected.lbPerMwh.toFixed(1)} <span className="text-sm">lb CO₂e/MWh</span></p></div>
          <div aria-live="polite"><p className="text-sm text-muted-foreground">Estimated emissions</p>
            {valid ? <output className="mt-1 block text-xl font-semibold text-emerald-glow">{metric.format(tonnes)} t CO₂e</output>
              : <p className="mt-1 text-sm">Enter a finite electricity quantity of zero or more MWh.</p>}</div>
        </div>
      </section>
      <section className={panel} aria-labelledby="rates-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="rates-title" className="text-lg font-semibold">Subregion output rates</h2>
          <a className="text-sm text-emerald-glow underline" href={csvUrl} download="eGRID2023_US_Subregion_CO2e_Factors.csv">Download factors (CSV)</a>
        </div>
        <p className="my-3 text-sm text-muted-foreground">U.S. benchmark · {national.lbPerMwh.toFixed(1)} lb CO₂e/MWh</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <caption className="sr-only">2023 electricity output emissions by eGRID subregion</caption>
          <thead className="border-b border-line text-muted-foreground"><tr><th scope="col" className="py-2">Code</th><th scope="col">Subregion</th><th scope="col" className="text-right">lb CO₂e/MWh</th></tr></thead>
          <tbody>{regions.map((row) => <tr key={row.code} className="border-b border-line/50">
            <th scope="row" className="py-2 font-medium">{row.code}</th><td className="px-1">{row.name}</td><td className="text-right tabular-nums">{row.lbPerMwh.toFixed(1)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Rates describe electricity generated in 2023. The estimate equals MWh × lb CO₂e/MWh × 0.45359237 ÷ 1,000. The scenario excludes transmission losses and contractual instruments. <a href={source} className="underline">EPA eGRID2023 Summary Tables, revision 2, Table 1</a>.</p>
      </section>
    </article>
  );
}
