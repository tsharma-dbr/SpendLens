"""SpendLens Pro: a one-time payment that upgrades the shared workspace, through any configured gateway.
Prices live here (server-side only); the client never sends an amount."""

import os

import razorpay
from fastapi import HTTPException

from lib.db import db
from lib.workspace import now_iso

PLAN_ID = "pro"
PLAN_NAME = "SpendLens Pro"
PLAN_AMOUNT_PAISE = 399900  # ₹3,999.00 (Razorpay, Cashfree)
PLAN_CURRENCY = "INR"
USD_PRICE_CENTS = 4900  # $49.00 (Stripe, PayPal, Square)
PRO_FEATURES = [
    "AI advisor chat grounded in your numbers",
    "AI explanations for every unusual-spend alert",
    "AI-drafted business cases with 30-60-90 day roadmaps",
    "Board-ready PDF report, slide deck and Excel workbook",
]

# provider id -> (display name, currency, minor-unit amount, payment methods)
GATEWAYS = {
    "razorpay": ("Razorpay", "INR", PLAN_AMOUNT_PAISE, "UPI, cards, netbanking, wallets"),
    "cashfree": ("Cashfree", "INR", PLAN_AMOUNT_PAISE, "UPI, cards, netbanking, wallets"),
    "stripe": ("Stripe", "USD", USD_PRICE_CENTS, "Cards, Apple Pay, Google Pay"),
    "paypal": ("PayPal", "USD", USD_PRICE_CENTS, "PayPal balance, cards"),
    "square": ("Square", "USD", USD_PRICE_CENTS, "Cards via a Square invoice"),
}


def env(name: str) -> str:
    return os.environ.get(name, "").strip()


def key_id() -> str:
    return env("RAZORPAY_KEY_ID")


def configured() -> bool:
    """Razorpay keys present (kept for the Razorpay endpoints)."""
    return bool(key_id() and env("RAZORPAY_KEY_SECRET"))


def gateway_configured(provider: str) -> bool:
    if provider == "razorpay":
        return configured()
    if provider == "cashfree":
        return bool(env("CASHFREE_APP_ID") and env("CASHFREE_SECRET_KEY"))
    if provider == "stripe":
        # sk_test_emergent is a shared platform placeholder, not the owner's Stripe account
        k = env("STRIPE_API_KEY")
        return bool(k) and k != "sk_test_emergent"
    if provider == "paypal":
        return bool(env("PAYPAL_CLIENT_ID") and env("PAYPAL_CLIENT_SECRET"))
    if provider == "square":
        return bool(env("SQUARE_CONNECTION_ID"))
    return False


def gateway_test_mode(provider: str) -> bool:
    if provider == "razorpay":
        return key_id().startswith("rzp_test_")
    if provider == "cashfree":
        return env("CASHFREE_ENV").lower() != "production"
    if provider == "stripe":
        return env("STRIPE_API_KEY").startswith("sk_test_")
    if provider == "paypal":
        return env("PAYPAL_MODE").lower() != "live"
    return False  # Square: the connected seller account is live


def any_configured() -> bool:
    return any(gateway_configured(p) for p in GATEWAYS)


def client() -> razorpay.Client:
    if not configured():
        raise HTTPException(status_code=503, detail="Razorpay is not set up yet")
    return razorpay.Client(auth=(key_id(), env("RAZORPAY_KEY_SECRET")))


async def workspace_plan() -> dict:
    doc = await db.settings.find_one({"key": "plan"}, {"_id": 0})
    return (doc or {}).get("value") or {"plan": "free"}


async def is_pro() -> bool:
    return (await workspace_plan()).get("plan") == PLAN_ID


async def require_pro() -> None:
    """FastAPI dependency for Pro-only routes (402 so the UI can show the upgrade card)."""
    # Until at least one gateway is set up there is nothing to buy, so Pro features stay open.
    if any_configured() and not await is_pro():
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
            "order_id": order_id, "provider": (pay or {}).get("provider", "razorpay")}}}, upsert=True)
    return bool(res.modified_count)
