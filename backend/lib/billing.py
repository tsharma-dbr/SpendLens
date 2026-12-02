"""SpendLens Pro: a one-time Razorpay payment that upgrades the shared workspace.
The price lives here (server-side only); the client never sends an amount."""

import os

import razorpay
from fastapi import HTTPException

from lib.db import db
from lib.workspace import now_iso

PLAN_ID = "pro"
PLAN_NAME = "SpendLens Pro"
PLAN_AMOUNT_PAISE = 399900  # ₹3,999.00
PLAN_CURRENCY = "INR"
PRO_FEATURES = [
    "AI advisor chat grounded in your numbers",
    "AI explanations for every unusual-spend alert",
    "AI-drafted business cases with 30-60-90 day roadmaps",
    "Board-ready PDF report, slide deck and Excel workbook",
]


def key_id() -> str:
    return os.environ.get("RAZORPAY_KEY_ID", "")


def configured() -> bool:
    return bool(key_id() and os.environ.get("RAZORPAY_KEY_SECRET"))


def client() -> razorpay.Client:
    if not configured():
        raise HTTPException(status_code=503, detail="Payments are not set up yet")
    return razorpay.Client(auth=(key_id(), os.environ["RAZORPAY_KEY_SECRET"]))


async def workspace_plan() -> dict:
    doc = await db.settings.find_one({"key": "plan"}, {"_id": 0})
    return (doc or {}).get("value") or {"plan": "free"}


async def is_pro() -> bool:
    return (await workspace_plan()).get("plan") == PLAN_ID


async def require_pro() -> None:
    """FastAPI dependency for Pro-only routes (402 so the UI can show the upgrade card)."""
    # Until Razorpay keys are saved there is nothing to buy, so Pro features stay open to everyone.
    if configured() and not await is_pro():
        raise HTTPException(status_code=402, detail="This is a SpendLens Pro feature — an admin can upgrade on the Plan & Billing page.")


async def mark_paid(order_id: str, payment_id: str, method: str | None, via: str) -> bool:
    """Idempotent: flips the order to paid once and upgrades the workspace. Returns True if it changed."""
    res = await db.payments.update_one(
        {"order_id": order_id, "status": {"$ne": "paid"}},
        {"$set": {"status": "paid", "payment_id": payment_id, "method": method, "paid_at": now_iso(), "confirmed_via": via}},
    )
    if res.modified_count:
        pay = await db.payments.find_one({"order_id": order_id}, {"_id": 0})
        await db.settings.update_one({"key": "plan"}, {"$set": {"value": {
            "plan": PLAN_ID, "unlocked_at": now_iso(), "unlocked_by": (pay or {}).get("user_name", ""),
            "order_id": order_id}}}, upsert=True)
    return bool(res.modified_count)
