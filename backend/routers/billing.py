"""Plan & Billing: Razorpay order → Checkout in the browser → server-side signature + payment check."""

import json
import os
import uuid

import razorpay
from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from lib import billing
from lib.auth import current_member, require_role
from lib.db import db
from lib.workspace import now_iso
from models.schemas import BillingOrder, BillingStatus, BillingVerifyIn, PaymentRecord

router = APIRouter()  # signed-in routes (server.py adds current_member)
webhook_router = APIRouter()  # Razorpay calls this without a user session


def _record(d: dict) -> PaymentRecord:
    return PaymentRecord(order_id=d["order_id"], amount=d["amount"] / 100, currency=d["currency"], status=d["status"],
                         user_name=d.get("user_name", ""), method=d.get("method"), created_at=d["created_at"],
                         paid_at=d.get("paid_at"))


@router.get("/billing", response_model=BillingStatus)
async def billing_status():
    plan = await billing.workspace_plan()
    return BillingStatus(
        plan=plan.get("plan", "free"), is_pro=plan.get("plan") == billing.PLAN_ID,
        unlocked_at=plan.get("unlocked_at"), unlocked_by=plan.get("unlocked_by"),
        plan_name=billing.PLAN_NAME, price=billing.PLAN_AMOUNT_PAISE / 100, currency=billing.PLAN_CURRENCY,
        features=billing.PRO_FEATURES, payments_configured=billing.configured(),
        test_mode=billing.key_id().startswith("rzp_test_"),
    )


@router.post("/billing/order", response_model=BillingOrder)
async def create_order(member: dict = Depends(require_role("admin"))):
    if await billing.is_pro():
        raise HTTPException(status_code=409, detail="This workspace is already on SpendLens Pro")
    rp = billing.client()
    receipt = f"sl_{uuid.uuid4().hex[:20]}"
    try:
        order = await run_in_threadpool(rp.order.create, {
            "amount": billing.PLAN_AMOUNT_PAISE, "currency": billing.PLAN_CURRENCY, "receipt": receipt,
            "notes": {"plan": billing.PLAN_ID, "user_id": member["user_id"]}})
    except razorpay.errors.BadRequestError:
        raise HTTPException(status_code=502, detail="Razorpay rejected the request — check the saved Razorpay keys")
    await db.payments.insert_one({
        "order_id": order["id"], "receipt": receipt, "plan": billing.PLAN_ID, "amount": billing.PLAN_AMOUNT_PAISE,
        "currency": billing.PLAN_CURRENCY, "status": "created", "user_id": member["user_id"],
        "user_name": member.get("name") or member.get("email", ""), "created_at": now_iso()})
    return BillingOrder(order_id=order["id"], amount=billing.PLAN_AMOUNT_PAISE, currency=billing.PLAN_CURRENCY,
                        key_id=billing.key_id(), name=billing.PLAN_NAME,
                        prefill_name=member.get("name", ""), prefill_email=member.get("email", ""))


@router.post("/billing/verify", response_model=BillingStatus)
async def verify_payment(body: BillingVerifyIn, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"order_id": body.razorpay_order_id}, {"_id": 0})
    if pay is None:
        raise HTTPException(status_code=404, detail="Order not found")
    rp = billing.client()
    try:
        rp.utility.verify_payment_signature({
            "razorpay_order_id": body.razorpay_order_id, "razorpay_payment_id": body.razorpay_payment_id,
            "razorpay_signature": body.razorpay_signature})
    except razorpay.errors.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Payment signature did not match")
    # Trust Razorpay's own record, not the browser: right order, right amount, money actually taken.
    p = await run_in_threadpool(rp.payment.fetch, body.razorpay_payment_id)
    if p.get("order_id") != body.razorpay_order_id or p.get("amount") != pay["amount"] or p.get("status") not in ("captured", "authorized"):
        raise HTTPException(status_code=400, detail="Payment is not complete yet")
    await billing.mark_paid(body.razorpay_order_id, body.razorpay_payment_id, p.get("method"), "checkout")
    return await billing_status()


@router.get("/billing/payments", response_model=list[PaymentRecord], dependencies=[Depends(require_role("admin"))])
async def list_payments():
    docs = await db.payments.find({"status": {"$ne": "created"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [_record(d) for d in docs]


@webhook_router.post("/billing/webhook")
async def razorpay_webhook(request: Request):
    """Optional backup path: set RAZORPAY_WEBHOOK_SECRET and point a Razorpay webhook (payment.captured, order.paid) here."""
    secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    if not secret or not billing.configured():
        raise HTTPException(status_code=404)
    raw = (await request.body()).decode()
    try:
        billing.client().utility.verify_webhook_signature(raw, request.headers.get("x-razorpay-signature", ""), secret)
    except razorpay.errors.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Invalid signature")
    event = json.loads(raw)
    entity = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    if event.get("event") in ("payment.captured", "order.paid") and entity.get("order_id"):
        pay = await db.payments.find_one({"order_id": entity["order_id"]}, {"_id": 0})
        if pay and entity.get("amount") == pay["amount"]:
            await billing.mark_paid(entity["order_id"], entity.get("id", ""), entity.get("method"), "webhook")
    elif event.get("event") == "payment.failed" and entity.get("order_id"):
        await db.payments.update_one({"order_id": entity["order_id"], "status": "created"},
                                     {"$set": {"status": "failed", "method": entity.get("method")}})
    return {"status": "ok"}
