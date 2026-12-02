"""File parsing, cleaning and the background ingestion job (sample generation or upload)."""

import asyncio
import logging
import re
from pathlib import Path

import pandas as pd

from lib import datagen
from lib.carbon import compute_co2e, scope_for
from lib.db import db
from lib.workspace import now_iso, set_active_dataset

logger = logging.getLogger(__name__)
BATCH = 5000

SYNONYMS: dict[str, list[str]] = {
    "date": ["date", "transaction_date", "txn_date", "posting_date", "invoice_date", "posted", "trans_date", "paid_date"],
    "vendor": ["vendor", "supplier", "merchant", "payee", "vendor_name", "supplier_name", "company"],
    "amount": ["amount", "total", "spend", "cost", "value", "amount_usd", "net_amount", "total_amount", "price", "usd"],
    "category": ["category", "spend_category", "expense_type", "gl_category", "type", "expense_category"],
    "department": ["department", "dept", "cost_center", "business_unit", "team", "division"],
    "description": ["description", "memo", "details", "narrative", "item", "line_description", "notes"],
    "invoice_no": ["invoice_no", "invoice", "invoice_number", "invoice_id", "reference", "ref", "po_number"],
    "seats_purchased": ["seats_purchased", "licenses", "seats", "licenses_purchased", "licences"],
    "seats_used": ["seats_used", "active_users", "licenses_used", "active_seats", "used_seats"],
    "travel_mode": ["travel_mode", "mode", "transport_mode"],
    "distance_km": ["distance_km", "distance", "km"],
    "kwh": ["kwh", "energy_kwh", "usage_kwh"],
    "co2e_kg": ["co2e_kg", "co2e", "carbon_kg", "emissions_kg", "kg_co2e"],
    "txn_id": ["txn_id", "transaction_id", "id", "txn"],
}
NUMERIC = ["seats_purchased", "seats_used", "distance_km", "kwh", "co2e_kg"]

VENDOR_CATEGORY = {v: cat for cat, spec in datagen.CATALOG.items() for v, _ in spec[1]}
VENDOR_CATEGORY.update({v: "SaaS" for v in datagen.SUBSCRIPTIONS})
KEYWORDS = [
    (r"aws|azure|cloud|gcp|hosting|server", "Cloud"),
    (r"saas|software|license|subscription|slack|zoom|adobe|salesforce|atlassian", "SaaS"),
    (r"air|flight|airline|hotel|rail|uber|lyft|taxi|travel|hertz|train", "Travel"),
    (r"ads|advert|marketing|agency|media", "Marketing"),
    (r"electric|energy|gas|power|fuel|utility", "Energy"),
    (r"dell|apple|lenovo|hardware|laptop|hp", "Hardware"),
    (r"consult|legal|deloitte|accenture|kpmg|pwc|advisory|audit", "Professional Services"),
    (r"office|facility|rent|cleaning|janitor|catering", "Facilities"),
    (r"fedex|ups|dhl|shipping|freight|logistic|courier", "Logistics"),
]


def _norm(col: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(col).strip().lower()).strip("_")


def map_columns(columns: list[str]) -> dict[str, str]:
    """canonical -> source column."""
    normed = {_norm(c): c for c in columns}
    mapping: dict[str, str] = {}
    for canon, syns in SYNONYMS.items():
        for s in syns:
            if s in normed and normed[s] not in mapping.values():
                mapping[canon] = normed[s]
                break
    return mapping


def _infer_category(vendor: str, desc: str) -> str:
    if vendor in VENDOR_CATEGORY:
        return VENDOR_CATEGORY[vendor]
    text = f"{vendor} {desc}".lower()
    for pat, cat in KEYWORDS:
        if re.search(pat, text):
            return cat
    return "Other"


def parse_file(path: str) -> tuple[list[dict], list[dict], dict[str, str], int]:
    """Returns (clean rows, error samples, column mapping, bad row count). Never raises on bad rows."""
    p = Path(path)
    if p.suffix.lower() in (".xlsx", ".xls"):
        df = pd.read_excel(p, dtype=str)
    else:
        df = pd.read_csv(p, dtype=str, keep_default_na=False, encoding_errors="replace", on_bad_lines="skip",
                         sep=None, engine="python")
    df = df.fillna("")
    mapping = map_columns(list(df.columns))
    missing = [c for c in ("date", "vendor", "amount") if c not in mapping]
    if missing:
        raise ValueError(f"Missing required column(s): {', '.join(missing)}. Found: {', '.join(map(str, df.columns))}")

    out = pd.DataFrame(index=df.index)
    for canon, src in mapping.items():
        out[canon] = df[src].astype(str).str.strip()

    raw_amt = out["amount"]
    neg = raw_amt.str.match(r"^\(.*\)$") | raw_amt.str.startswith("-")
    amt = pd.to_numeric(raw_amt.str.replace(r"[^0-9.]", "", regex=True), errors="coerce")
    out["amount"] = amt.where(~neg, -amt)

    dates = pd.to_datetime(out["date"], errors="coerce")
    retry = dates.isna() & (out["date"] != "")
    if retry.any():
        dates.loc[retry] = pd.to_datetime(out.loc[retry, "date"], errors="coerce", format="mixed")
    out["date"] = dates.dt.strftime("%Y-%m-%d")

    for c in NUMERIC:
        if c in out:
            out[c] = pd.to_numeric(out[c].str.replace(r"[^0-9.]", "", regex=True), errors="coerce")

    reasons = pd.Series("", index=out.index)
    reasons[out["vendor"] == ""] = "blank vendor"
    reasons[out["amount"].isna()] = "invalid amount"
    reasons[out["date"].isna()] = "unreadable date"
    bad_mask = reasons != ""
    errors = [{"row": int(i) + 2, "reason": reasons[i]} for i in out.index[bad_mask][:25]]
    good = out[~bad_mask]

    rows: list[dict] = []
    for i, rec in enumerate(good.to_dict("records")):
        row = {k: (None if (isinstance(v, float) and pd.isna(v)) or v == "" else v) for k, v in rec.items()}
        row["vendor"] = str(row["vendor"])[:120]
        row["description"] = row.get("description") or ""
        row["category"] = (str(row["category"]).title() if row.get("category") else
                           _infer_category(row["vendor"], row["description"]))
        if row["category"] == "Saas":
            row["category"] = "SaaS"
        row["department"] = row.get("department") or "Unassigned"
        row["txn_id"] = str(row.get("txn_id") or f"UP-{i + 1:07d}")
        row["amount"] = round(float(row["amount"]), 2)
        if row.get("co2e_kg") is None:
            row["co2e_kg"] = compute_co2e(row)
        row["scope"] = scope_for(row)
        rows.append(row)
    return rows, errors, mapping, int(bad_mask.sum())


async def _job(job_id: str, **fields) -> None:
    await db.jobs.update_one({"id": job_id}, {"$set": {**fields, "updated_at": now_iso()}})


async def run_ingest(job_id: str, dataset_id: str, *, path: str | None = None, sample_rows: int | None = None) -> None:
    from lib.analytics import detect_anomalies  # local import avoids a cycle

    try:
        await _job(job_id, status="running", stage="Validating & cleaning", progress=5)
        if path:
            rows, errors, mapping, bad = await asyncio.to_thread(parse_file, path)
        else:
            rows = await asyncio.to_thread(datagen.generate, sample_rows or 50_000)
            errors, mapping, bad = [], {}, 0
        if not rows:
            raise ValueError("No valid rows found in the file.")
        await _job(job_id, stage="Ingesting rows", progress=15, rows_total=len(rows) + bad, rows_bad=bad,
                   errors=errors, mapping=mapping)
        total = len(rows)
        for start in range(0, total, BATCH):
            chunk = rows[start:start + BATCH]
            for r in chunk:
                r["dataset_id"] = dataset_id
                r["month"] = r["date"][:7]
            await db.transactions.insert_many(chunk, ordered=False)
            done = min(start + BATCH, total)
            await _job(job_id, progress=15 + int(65 * done / total), rows_ok=done)

        await _job(job_id, stage="Calculating KPIs & carbon", progress=82)
        agg = await db.transactions.aggregate([
            {"$match": {"dataset_id": dataset_id}},
            {"$group": {"_id": None, "n": {"$sum": 1}, "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"},
                        "dmin": {"$min": "$date"}, "dmax": {"$max": "$date"}}},
        ]).to_list(1)
        s = agg[0]
        await db.datasets.update_one({"id": dataset_id}, {"$set": {
            "row_count": s["n"], "total_spend": round(s["spend"], 2), "total_co2e_kg": round(s["co2"], 2),
            "date_min": s["dmin"], "date_max": s["dmax"],
        }})
        await _job(job_id, stage="Running anomaly detection", progress=90)
        await detect_anomalies(dataset_id)
        await db.datasets.update_one({"id": dataset_id}, {"$set": {"status": "ready"}})
        await set_active_dataset(dataset_id)
        await _job(job_id, status="done", stage="Complete", progress=100)
    except Exception as exc:  # report, never crash the server
        logger.exception("ingest failed")
        await db.transactions.delete_many({"dataset_id": dataset_id})
        await db.datasets.update_one({"id": dataset_id}, {"$set": {"status": "failed", "error": str(exc)}})
        await _job(job_id, status="failed", stage="Failed", message=str(exc)[:500])
    finally:
        if path:
            Path(path).unlink(missing_ok=True)
