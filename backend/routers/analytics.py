"""Dashboard KPIs, transactions explorer, anomalies and scenarios — all on the active dataset."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from lib import analytics, llm, scenarios
from lib.db import db
from lib.billing import require_pro
from lib.safety import rate_limit
from lib.workspace import get_active_dataset_id
from models.schemas import (Anomaly, Dashboard, FilterOptions, ScenarioComputeRequest, ScenarioResult,
                            ScenarioTemplate, TransactionPage)

router = APIRouter()

EXPLAIN_SYSTEM = (
    "You are SpendLens, a finance and sustainability advisor. Explain a flagged spend anomaly to a business "
    "manager in 90-140 words: what happened, likely root causes, and 2-3 concrete next checks. Use ONLY the "
    "numbers provided; never invent figures. Plain text, no markdown headings."
)


async def active() -> str:
    ds = await get_active_dataset_id()
    if not ds:
        raise HTTPException(409, "No dataset is ready yet — sample data is still loading or an upload is processing.")
    return ds


@router.get("/dashboard", response_model=Dashboard)
async def get_dashboard(start: str | None = None, end: str | None = None, category: str | None = None,
                        department: str | None = None, vendor: str | None = None):
    ds = await active()
    return await analytics.dashboard(ds, analytics.build_match(ds, start, end, category, department, vendor))


@router.get("/filters", response_model=FilterOptions)
async def get_filters():
    return await analytics.filter_options(await active())


@router.get("/transactions", response_model=TransactionPage)
async def get_transactions(start: str | None = None, end: str | None = None, category: str | None = None,
                           department: str | None = None, vendor: str | None = None, q: str | None = None,
                           sort: str = "date", order: Literal["asc", "desc"] = "desc",
                           page: int = Query(1, ge=1, le=100_000), page_size: int = Query(50, ge=10, le=200)):
    ds = await active()
    return await analytics.transactions(analytics.build_match(ds, start, end, category, department, vendor),
                                        q, sort, order, page, page_size)


@router.get("/anomalies", response_model=list[Anomaly])
async def get_anomalies():
    ds = await active()
    docs = await db.anomalies.find({"dataset_id": ds, "status": "open"}, {"_id": 0}).sort("amount_at_stake", -1).to_list(500)
    return [Anomaly(**d) for d in docs]


@router.post("/anomalies/recompute", response_model=list[Anomaly])
async def recompute():
    ds = await active()
    await analytics.detect_anomalies(ds)
    return await get_anomalies()


@router.post("/anomalies/{anomaly_id}/explain", response_model=Anomaly, dependencies=[Depends(require_pro), Depends(rate_limit("ai", 15, 60))])
async def explain(anomaly_id: str, refresh: bool = False):
    doc = await db.anomalies.find_one({"id": anomaly_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Anomaly not found")
    if doc.get("ai_explanation") and not refresh:
        return Anomaly(**doc)
    facts = "\n".join([f"Finding: {doc['title']}", f"Type: {doc['type']}", f"Vendor: {doc['vendor']}",
                       f"Category: {doc['category']}", f"Severity: {doc['severity']}",
                       f"Money at stake: ${doc['amount_at_stake']:,.0f}", f"Carbon implication: {doc['co2e_kg']:,.0f} kg CO2e",
                       f"Formula: {doc['formula']}", "Inputs: " + "; ".join(f"{k} = {v}" for k, v in doc["inputs"].items()),
                       "Evidence: " + " | ".join(doc["evidence"][:6])])
    try:
        text = await llm.complete(EXPLAIN_SYSTEM, facts, timeout=60)
    except Exception:
        raise HTTPException(503, "The AI advisor is unavailable right now. The calculated figures are unaffected — please retry shortly.")
    await db.anomalies.update_one({"id": anomaly_id}, {"$set": {"ai_explanation": text}})
    doc["ai_explanation"] = text
    return Anomaly(**doc)


@router.get("/scenarios", response_model=list[ScenarioTemplate])
async def list_scenarios():
    b = await scenarios.baselines(await active())
    return [scenarios.template_view(tid, b[tid]) for tid in scenarios.TEMPLATES]


@router.post("/scenarios/compute", response_model=ScenarioResult)
async def compute_scenario(req: ScenarioComputeRequest):
    if req.template_id not in scenarios.TEMPLATES:
        raise HTTPException(404, "Unknown scenario")
    b = await scenarios.baselines(await active())
    return scenarios.compute(req.template_id, b[req.template_id], req.params_a, req.params_b)
