"""AI advisor chat (SSE), AI-drafted recommendations with human review, and the audit log."""

import json
import logging
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from lib import analytics, llm, scenarios
from lib.db import db
from lib.auth import require_role
from lib.billing import require_pro
from lib.safety import rate_limit
from lib.workspace import audit, new_id, now_iso
from models.schemas import (AuditEntry, ChatMessage, ChatRequest, DecisionRequest, DraftRequest, ProgressRequest,
                            Recommendation, RecommendationEdit)
from routers.analytics import active

router = APIRouter()
logger = logging.getLogger(__name__)

CHAT_SYSTEM = (
    "You are SpendLens Advisor, an expert in business cost optimisation and corporate sustainability. "
    "Answer using ONLY the computed figures in the DATA block. Quote the exact numbers you rely on and name the "
    "metric they come from. If the data does not contain the answer, say so and suggest which view in the app "
    "(Dashboard, Transactions, Anomaly Radar, Scenario Simulator) would help. Never invent or recalculate figures "
    "beyond simple arithmetic you show. Be concise (under 220 words), use short paragraphs or bullets, and end "
    "with a line starting 'Figures used:' listing the numbers you cited."
)
DRAFT_SYSTEM = (
    "You are SpendLens, drafting a business-case recommendation for human review. Use ONLY the figures given. "
    "Return STRICT JSON with keys: title (<=10 words), summary (2 sentences), business_case (120-180 words: problem, "
    "chosen option vs alternative, savings, carbon impact, payback, key risks and mitigations), day_30, day_60, day_90 "
    "(each one or two sentences of concrete actions). No markdown, no code fences."
)


def _sse(obj: dict) -> str:
    return f"data: {json.dumps(obj)}\n\n"


@router.get("/advisor/history", response_model=list[ChatMessage])
async def history():
    docs = await db.chat_messages.find({}, {"_id": 0}).sort("created_at", -1).to_list(60)
    return [ChatMessage(**d) for d in reversed(docs)]


@router.delete("/advisor/history", response_model=list[ChatMessage], dependencies=[Depends(require_role("admin"))])
async def clear_history():
    await db.chat_messages.delete_many({})  # explicit "clear conversation" action
    return []


@router.post("/advisor/chat", dependencies=[Depends(require_pro), Depends(rate_limit("ai", 15, 60))])
async def chat(req: ChatRequest):
    ds = await active()
    context = await analytics.ai_context(ds)
    prior = await history()
    await db.chat_messages.insert_one({"id": new_id(), "role": "user", "content": req.message, "created_at": now_iso()})
    convo = "\n".join(f"{m.role.upper()}: {m.content}" for m in prior[-6:])
    prompt = f"DATA (computed, authoritative):\n{context}\n\nRECENT CONVERSATION:\n{convo or '(none)'}\n\nQUESTION: {req.message}"

    async def gen():
        parts: list[str] = []
        try:
            async for chunk in llm.stream(CHAT_SYSTEM, prompt):
                parts.append(chunk)
                yield _sse({"delta": chunk})
            text = "".join(parts).strip() or "I could not produce an answer — please rephrase."
            msg = {"id": new_id(), "role": "assistant", "content": text, "created_at": now_iso()}
            await db.chat_messages.insert_one(dict(msg))
            yield _sse({"done": True, "message": msg})
        except Exception:
            logger.exception("advisor stream failed")
            yield _sse({"error": "The AI advisor is unavailable right now. Your data and figures are unaffected — please retry."})

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _parse_json(text: str) -> dict | None:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        return None
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    keys = {"title", "summary", "business_case", "day_30", "day_60", "day_90"}
    return data if keys <= data.keys() else None


@router.post("/recommendations/draft", response_model=Recommendation, dependencies=[Depends(require_pro), Depends(rate_limit("ai", 15, 60))])
async def draft(req: DraftRequest):
    ds = await active()
    if req.anomaly_id:
        a = await db.anomalies.find_one({"id": req.anomaly_id}, {"_id": 0})
        if not a:
            raise HTTPException(404, "Anomaly not found")
        target, co2, source, ref = a["amount_at_stake"], a["co2e_kg"], "anomaly", a["title"]
        facts = (f"Finding: {a['title']}\nMoney at stake: ${target:,.0f}\nCarbon: {co2:,.0f} kg CO2e\n"
                 f"Formula: {a['formula']}\nInputs: " + "; ".join(f"{k}={v}" for k, v in a["inputs"].items()))
        fallback_title = f"Resolve: {a['title'][:70]}"
        fallback_choice = "Investigate and remediate the flagged spend"
    elif req.template_id in scenarios.TEMPLATES:
        tid = req.template_id
        b = (await scenarios.baselines(ds))[tid]
        res = scenarios.compute(tid, b, req.params_a, req.params_b)
        pick = req.option or res["recommended"]
        other = "b" if pick == "a" else "a"
        t = scenarios.TEMPLATES[tid]
        chosen, alt = res[pick], res[other]
        target, co2, source, ref = max(chosen["annual_savings"], 0), chosen["carbon_reduction_kg"], "scenario", t["title"]

        def line(k, r):
            return (f"{t[k]['name']}: annual savings ${r['annual_savings']:,.0f}, CO2 reduction {r['carbon_reduction_kg']:,.0f} kg, "
                    f"implementation ${r['implementation_cost']:,.0f}, payback {r['payback_months'] or 'n/a'} months, "
                    f"3-yr net ${r['net_3yr']:,.0f}, range ${r['worst']:,.0f}–${r['best']:,.0f}. Risks: {'; '.join(t[k]['risks'])}")

        facts = (f"Issue: {t['issue']}\nBaseline: {b['label']} spend ${b['spend']:,.0f}, carbon {b['co2e_kg']:,.0f} kg\n"
                 f"CHOSEN OPTION — {line(pick, chosen)}\nALTERNATIVE — {line(other, alt)}\n{res['score_formula']}")
        fallback_title = t[pick]["name"]
        fallback_choice = f"{t[pick]['name']} (preferred over {t[other]['name']})"
    else:
        raise HTTPException(400, "Provide either anomaly_id or a valid template_id")

    data, ai = None, False
    try:
        data = _parse_json(await llm.complete(DRAFT_SYSTEM, facts, timeout=90))
        ai = data is not None
    except Exception:
        logger.warning("draft AI failed; using deterministic template")
    if not data:
        data = {"title": fallback_title,
                "summary": f"{fallback_choice}. Expected annual savings ${target:,.0f} and {co2:,.0f} kg CO2e reduction.",
                "business_case": f"Based on the computed figures:\n{facts}",
                "day_30": "Validate the figures with owners, confirm scope and assign an accountable lead.",
                "day_60": "Execute the change for the highest-value items and communicate the new policy.",
                "day_90": "Measure realised savings and carbon reduction against target and report to leadership."}
    ts = now_iso()
    rec = Recommendation(id=new_id(), title=str(data["title"])[:200], source=source, source_ref=ref,
                         summary=str(data["summary"]), business_case=str(data["business_case"]),
                         roadmap={"day_30": str(data["day_30"]), "day_60": str(data["day_60"]), "day_90": str(data["day_90"])},
                         target_savings=round(target, 2), carbon_reduction_kg=round(co2, 2), status="pending",
                         label="ai_drafted", ai_generated=ai, stage="planned", created_at=ts, updated_at=ts)
    await db.recommendations.insert_one(rec.model_dump())
    await audit("draft", "recommendation", rec.id, "AI (Claude Sonnet 4.5)" if ai else "System template",
                f"Drafted '{rec.title}' from {source}: {ref}")
    return rec


async def _get(rec_id: str) -> dict:
    doc = await db.recommendations.find_one({"id": rec_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Recommendation not found")
    return doc


@router.get("/recommendations", response_model=list[Recommendation])
async def list_recs():
    docs = await db.recommendations.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Recommendation(**d) for d in docs]


@router.put("/recommendations/{rec_id}", response_model=Recommendation)
async def edit(rec_id: str, req: RecommendationEdit):
    doc = await _get(rec_id)
    upd = {**req.model_dump(exclude={"editor"}), "label": "human_edited", "updated_at": now_iso()}
    await db.recommendations.update_one({"id": rec_id}, {"$set": upd})
    await audit("edit", "recommendation", rec_id, req.editor, f"Edited '{req.title}'")
    return Recommendation(**{**doc, **upd})


@router.post("/recommendations/{rec_id}/decision", response_model=Recommendation)
async def decide(rec_id: str, req: DecisionRequest):
    doc = await _get(rec_id)
    status = "approved" if req.action == "approve" else "rejected"
    upd = {"status": status, "reviewer": req.reviewer, "review_note": req.note, "updated_at": now_iso()}
    await db.recommendations.update_one({"id": rec_id}, {"$set": upd})
    await audit(req.action, "recommendation", rec_id, req.reviewer,
                f"{status.capitalize()} '{doc['title']}'" + (f" — {req.note}" if req.note else ""))
    return Recommendation(**{**doc, **upd})


@router.patch("/recommendations/{rec_id}/progress", response_model=Recommendation)
async def progress(rec_id: str, req: ProgressRequest):
    doc = await _get(rec_id)
    if doc["status"] != "approved":
        raise HTTPException(400, "Only approved recommendations can be tracked")
    upd = {"stage": req.stage, "achieved_savings": round(req.achieved_savings, 2), "updated_at": now_iso()}
    await db.recommendations.update_one({"id": rec_id}, {"$set": upd})
    await audit("progress", "recommendation", rec_id, req.actor,
                f"'{doc['title']}' → {req.stage.replace('_', ' ')}, achieved ${req.achieved_savings:,.0f}")
    return Recommendation(**{**doc, **upd})


@router.get("/audit", response_model=list[AuditEntry])
async def audit_log():
    docs = await db.audit_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(300)
    return [AuditEntry(**d) for d in docs]
