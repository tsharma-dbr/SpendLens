/* All currency and carbon aggregates use hundredths of the source unit. */
"use strict";
const Lens = (() => {
  function csv(text) {
    text = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [], field = "", quoted = false, closed = false;
    const finish = () => { row.push(field); field = ""; closed = false; };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') field += ch;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === ",") finish();
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        finish(); if (row.length > 1 || row[0].trim()) rows.push(row); row = [];
      } else if (ch === '"' && !field && !closed) quoted = true;
      else if (ch === '"' || closed) throw Error("Unexpected character beside a quoted field.");
      else field += ch;
      if (row.length > 128 || field.length > 65536 || rows.length > 100001) throw Error("CSV exceeds the supported row, column or field limit.");
    }
    if (quoted) throw Error("A quoted field is missing its closing quote.");
    if (row.length || field || closed) { finish(); rows.push(row); }
    return rows;
  }
  function scaled(raw, record) {
    const s = raw.trim();
    if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(s)) throw Error("Record " + record + " needs a decimal number with up to two decimal places.");
    return Math.round(Number(s) * 100);
  }
  function importLedger(text) {
    const parsed = csv(text);
    if (parsed.length < 2 || parsed.length > 100001) throw Error("Choose a CSV with 1 to 100,000 data records.");
    const head = parsed[0].map(h => h.trim().toLowerCase());
    if (new Set(head).size !== head.length) throw Error("Column names must be unique.");
    const required = ["date","vendor","category","amount","co2e_kg"];
    for (const key of required) if (!head.includes(key)) throw Error("Missing column: " + key);
    const [di, vi, ci, ai, ki] = required.map(k => head.indexOf(k));
    const groups = new Map();
    let absSpend=0, absCarbon=0;
    for (let i=1; i<parsed.length; i++) {
      const r=parsed[i], record=i+1;
      if (r.length !== head.length) throw Error("Record " + record + " has the wrong number of fields.");
      const date=r[di].trim(), vendor=r[vi].trim(), category=r[ci].trim();
      const ts=Date.parse(date + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(ts) || new Date(ts).toISOString().slice(0,10)!==date)
        throw Error("Record " + record + " needs a valid YYYY-MM-DD date.");
      if (!vendor || !category || vendor.length>160 || category.length>160) throw Error("Record " + record + " needs a vendor and category of 1 to 160 characters.");
      const amount=scaled(r[ai],record), kg=scaled(r[ki],record);
      absSpend+=Math.abs(amount); absCarbon+=Math.abs(kg);
      if (!Number.isSafeInteger(absSpend) || !Number.isSafeInteger(absCarbon)) throw Error("Totals exceed the supported precision.");
      const m=date.slice(0,7), key=JSON.stringify([m,category,vendor]);
      const g=groups.get(key) || [m,category,vendor,0,0,0];
      g[3]++; g[4]+=amount; g[5]+=kg; groups.set(key,g);
    }
    return Array.from(groups.values());
  }
  function summary(groups, month, category) {
    let count=0, spend=0, carbon=0;
    const cats=new Map(), vendors=new Map();
    for (const [m,c,v,n,s,k] of groups) {
      if ((month && month!==m) || (category && category!==c)) continue;
      count+=n; spend+=s; carbon+=k;
      cats.set(c,(cats.get(c)||0)+s); vendors.set(v,(vendors.get(v)||0)+s);
    }
    const sorted=map=>Array.from(map).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
    return {count,spend,carbon,cats:sorted(cats),vendors:sorted(vendors)};
  }
  return {summary,importLedger};
})();
if (typeof module!=="undefined") module.exports=Lens;
