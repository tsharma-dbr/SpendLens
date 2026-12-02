"""Downloadable executive outputs and the Capstone submission pack."""

import asyncio
import csv
import io

from fastapi import Depends, APIRouter
from fastapi.responses import Response, StreamingResponse

from lib import analytics, reports
from lib.billing import require_pro
from lib.db import db
from lib.safety import safe_cell
from models.schemas import CapstonePack
from routers.analytics import active

router = APIRouter()

CSV_COLS = ["txn_id", "date", "vendor", "category", "department", "amount", "description", "invoice_no",
            "seats_purchased", "seats_used", "travel_mode", "distance_km", "kwh", "co2e_kg", "scope"]


async def _bundle():
    ds_id = await active()
    ds = await db.datasets.find_one({"id": ds_id}, {"_id": 0})
    d = await analytics.dashboard(ds_id, analytics.build_match(ds_id))
    an = await db.anomalies.find({"dataset_id": ds_id, "status": "open"}, {"_id": 0}).sort("amount_at_stake", -1).to_list(200)
    recs = await db.recommendations.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return ds, d, an, recs


def _file(data: bytes, name: str, mime: str) -> Response:
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/exports/report.pdf", dependencies=[Depends(require_pro)])
async def report_pdf():
    ds, d, an, recs = await _bundle()
    return _file(await asyncio.to_thread(reports.report_pdf, ds, d, an, recs), "SpendLens-Management-Report.pdf",
                 "application/pdf")


@router.get("/exports/deck.pptx", dependencies=[Depends(require_pro)])
async def deck():
    ds, d, an, recs = await _bundle()
    return _file(await asyncio.to_thread(reports.deck_pptx, ds, d, an, recs), "SpendLens-Executive-Deck.pptx",
                 "application/vnd.openxmlformats-officedocument.presentationml.presentation")


@router.get("/exports/workbook.xlsx", dependencies=[Depends(require_pro)])
async def workbook():
    _, d, an, recs = await _bundle()
    return _file(await asyncio.to_thread(reports.workbook_xlsx, d, an, recs), "SpendLens-KPIs-Anomalies.xlsx",
                 "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@router.get("/exports/dataset.csv")
async def dataset_csv():
    ds_id = await active()
    ds = await db.datasets.find_one({"id": ds_id}, {"name": 1})

    async def gen():
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(CSV_COLS)
        cursor = db.transactions.find({"dataset_id": ds_id}, {"_id": 0}).sort("date", 1).batch_size(5000)
        n = 0
        async for row in cursor:
            w.writerow(["" if row.get(c) is None else safe_cell(row.get(c)) for c in CSV_COLS])
            n += 1
            if n % 2000 == 0:
                yield buf.getvalue()
                buf.seek(0)
                buf.truncate()
        yield buf.getvalue()

    safe = "".join(ch if ch.isalnum() else "-" for ch in ds["name"])[:60].strip("-")
    return StreamingResponse(gen(), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{safe or "dataset"}.csv"'})


async def _pack() -> CapstonePack:
    ds, d, an, _ = await _bundle()
    stake = sum(a["amount_at_stake"] for a in an)
    co2_opp = sum(a["co2e_kg"] for a in an)
    rows = ds["row_count"]
    texts = {
        "description": ("Project description",
                        "SpendLens is a web and installable AI advisor that ingests large company spend files, computes cost "
                        "and carbon KPIs, flags unusual spend with transparent formulas, compares two alternative actions "
                        "side by side, and drafts recommendations with a 30-60-90 day roadmap that people approve."),
        "problem": ("Problem / opportunity statement",
                    f"Companies lose money and miss carbon targets because spend data is large, messy and scattered. In the "
                    f"Northwind sample, {len(an)} issues put ${stake:,.0f} at risk alongside {d['total_co2e_kg'] / 1000:,.0f} "
                    f"tonnes CO₂e. Finance and sustainability teams need one trustworthy view turning raw data into decisions."),
        "ai_tools": ("AI tools used",
                     "Claude Sonnet 4.5 (via Emergent LLM key) explains anomalies, answers plain-English questions grounded "
                     "in computed figures, and drafts business cases and roadmaps. Deterministic Python and MongoDB analytics "
                     "calculate every number; humans approve, edit or reject each AI draft, with a full audit log."),
        "outcomes": ("Outcomes and benefits",
                     f"Identified ${stake:,.0f} in recoverable spend and {co2_opp / 1000:,.0f} tonnes CO₂e reduction "
                     f"opportunities across {rows:,} transactions in seconds. Teams get faster spend reviews, transparent "
                     f"scenario comparisons, tracked savings delivery, and board-ready PDF, PowerPoint and Excel outputs."),
    }
    sections = [{"key": k, "title": t, "text": x, "words": len(x.split())} for k, (t, x) in texts.items()]
    stats = {"transactions": rows, "total_spend": d["total_spend"], "total_co2e_kg": d["total_co2e_kg"],
             "amount_at_stake": round(stake, 2), "anomalies": len(an), "co2e_opportunity_kg": round(co2_opp, 2)}
    return CapstonePack(sections=sections, stats=stats)


@router.get("/capstone", response_model=CapstonePack)
async def capstone():
    return await _pack()


@router.get("/exports/capstone-overview.pdf")
async def capstone_pdf():
    p = await _pack()
    data = await asyncio.to_thread(reports.capstone_pdf, [s.model_dump() for s in p.sections], p.stats)
    return _file(data, "SpendLens-Project-Overview.pdf", "application/pdf")
