"""Plan & Billing: one SpendLens Pro upgrade, payable through Razorpay, Cashfree, Stripe, PayPal or Square.
Every gateway is confirmed server-side with the provider before the workspace is upgraded."""

import json
import os
import uuid
from urllib.parse import urlparse

import razorpay
from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from lib import billing, gateways
from lib.auth import current_member, require_role
from lib.db import db
from lib.workspace import now_iso
from models.schemas import (BillingCheckout, BillingCheckoutIn, BillingConfirmIn, BillingOrder, BillingStatus,
                            BillingVerifyIn, Gateway, PaymentRecord)

router = APIRouter()  # signed-in routes (server.py adds current_member)
webhook_router = APIRouter()  # providers call these without a user session


def _record(d: dict) -> PaymentRecord:
    return PaymentRecord(order_id=d["order_id"], amount=d["amount"] / 100, currency=d["currency"], status=d["status"],
                         user_name=d.get("user_name", ""), method=d.get("method"), created_at=d["created_at"],
                         paid_at=d.get("paid_at"), provider=d.get("provider", "razorpay"))


def _base_url(request: Request) -> str:
    """Public base URL of this app (for Stripe's webhook), taken from the proxy headers."""
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host", "")).split(",")[0].strip()
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme).split(",")[0].strip()
    return f"{proto}://{host}/"


def _origin(request: Request, origin_url: str) -> str:
    """Return/success URLs only ever point back at this app."""
    o = urlparse(origin_url)
    if o.scheme not in ("http", "https") or not o.netloc:
        raise HTTPException(status_code=400, detail="Invalid origin")
    allowed = {urlparse(_base_url(request)).netloc}
    if request.headers.get("origin"):
        allowed.add(urlparse(request.headers["origin"]).netloc)
    if o.netloc not in allowed:
        raise HTTPException(status_code=400, detail="Origin does not match this app")
    return f"{o.scheme}://{o.netloc}"


@router.get("/billing", response_model=BillingStatus)
async def billing_status():
    plan = await billing.workspace_plan()
    gws = [Gateway(id=p, name=n, currency=cur, price=amt / 100, methods=m, configured=billing.gateway_configured(p),
                   test_mode=billing.gateway_test_mode(p)) for p, (n, cur, amt, m) in billing.GATEWAYS.items()]
    return BillingStatus(
        plan=plan.get("plan", "free"), is_pro=plan.get("plan") == billing.PLAN_ID,
        unlocked_at=plan.get("unlocked_at"), unlocked_by=plan.get("unlocked_by"),
        plan_name=billing.PLAN_NAME, price=billing.PLAN_AMOUNT_PAISE / 100, currency=billing.PLAN_CURRENCY,
        features=billing.PRO_FEATURES, payments_configured=billing.any_configured(),
        test_mode=any(g.configured and g.test_mode for g in gws), gateways=gws,
    )


async def _insert_payment(provider: str, ref: str, member: dict, extra: dict | None = None):
    _, cur, amt, _ = billing.GATEWAYS[provider]
    await db.payments.insert_one({
        "order_id": ref, "provider": provider, "plan": billing.PLAN_ID, "amount": amt, "currency": cur,
        "status": "created", "user_id": member["user_id"], "user_name": member.get("name") or member.get("email", ""),
        "created_at": now_iso(), **(extra or {})})


async def _guard_new_purchase(provider: str):
    if provider not in billing.GATEWAYS:
        raise HTTPException(status_code=404, detail="Unknown payment option")
    if not billing.gateway_configured(provider):
        raise HTTPException(status_code=503, detail=f"{billing.GATEWAYS[provider][0]} is not set up yet")
    if await billing.is_pro():
        raise HTTPException(status_code=409, detail="This workspace is already on SpendLens Pro")


# ------------------------------------------------------------------ Razorpay (in-page Checkout modal)
@router.post("/billing/order", response_model=BillingOrder)
async def create_order(member: dict = Depends(require_role("admin"))):
    await _guard_new_purchase("razorpay")
    rp = billing.client()
    receipt = f"sl_{uuid.uuid4().hex[:20]}"
    try:
        order = await run_in_threadpool(rp.order.create, {
            "amount": billing.PLAN_AMOUNT_PAISE, "currency": billing.PLAN_CURRENCY, "receipt": receipt,
            "notes": {"plan": billing.PLAN_ID, "user_id": member["user_id"]}})
    except razorpay.errors.BadRequestError:
        raise HTTPException(status_code=502, detail="Razorpay rejected the request — check the saved Razorpay keys")
    await _insert_payment("razorpay", order["id"], member, {"receipt": receipt})
    return BillingOrder(order_id=order["id"], amount=billing.PLAN_AMOUNT_PAISE, currency=billing.PLAN_CURRENCY,
                        key_id=billing.key_id(), name=billing.PLAN_NAME,
                        prefill_name=member.get("name", ""), prefill_email=member.get("email", ""))


@router.post("/billing/verify", response_model=BillingStatus)
async def verify_payment(body: BillingVerifyIn, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"order_id": body.razorpay_order_id, "provider": {"$in": ["razorpay", None]}}, {"_id": 0})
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


# ------------------------------------------------------------------ Stripe / PayPal / Cashfree / Square (hosted pages)
@router.post("/billing/checkout", response_model=BillingCheckout)
async def start_checkout(body: BillingCheckoutIn, request: Request, member: dict = Depends(require_role("admin"))):
    if body.provider == "razorpay":
        raise HTTPException(status_code=400, detail="Razorpay uses /billing/order")
    await _guard_new_purchase(body.provider)
    origin = _origin(request, body.origin_url)
    if body.provider == "stripe":
        s = await gateways.stripe_start(member, origin, _base_url(request))
    elif body.provider == "paypal":
        s = await gateways.paypal_start(member, origin)
    elif body.provider == "cashfree":
        s = await gateways.cashfree_start(member, origin)
    else:
        s = await gateways.square_start(member)
    await _insert_payment(body.provider, s.ref, member)
    return BillingCheckout(provider=body.provider, ref=s.ref, redirect_url=s.redirect_url,
                           cashfree_session_id=s.session_id,
                           cashfree_mode=gateways.cashfree_mode() if body.provider == "cashfree" else None)


async def _confirm(provider: str, ref: str, request: Request) -> gateways.Confirmed:
    if provider == "stripe":
        return await gateways.stripe_confirm(ref, _base_url(request))
    if provider == "paypal":
        return await gateways.paypal_confirm(ref)
    if provider == "cashfree":
        return await gateways.cashfree_confirm(ref)
    return await gateways.square_confirm(ref)


@router.post("/billing/confirm", response_model=BillingStatus)
async def confirm_checkout(body: BillingConfirmIn, request: Request):
    pay = await db.payments.find_one({"order_id": body.ref, "provider": body.provider}, {"_id": 0})
    if pay is None or body.provider == "razorpay":
        raise HTTPException(status_code=404, detail="Payment not found")
    if pay["status"] != "paid":
        c = await _confirm(body.provider, body.ref, request)
        if not c.paid:
            raise HTTPException(status_code=409, detail=f"{billing.GATEWAYS[body.provider][0]} has not confirmed this payment yet ({c.status or 'pending'})")
        await billing.mark_paid(body.ref, c.payment_id, c.method, "return")
    return await billing_status()


@router.get("/billing/payments", response_model=list[PaymentRecord], dependencies=[Depends(require_role("admin"))])
async def list_payments():
    docs = await db.payments.find({"status": {"$ne": "created"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [_record(d) for d in docs]


# ------------------------------------------------------------------ Webhooks (backup confirmation paths)
@webhook_router.post("/billing/webhook")
async def razorpay_webhook(request: Request):
    """Optional: set RAZORPAY_WEBHOOK_SECRET and point a Razorpay webhook (payment.captured, order.paid) here."""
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


@webhook_router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    if not billing.gateway_configured("stripe"):
        raise HTTPException(status_code=404)
    try:
        ev = await gateways.stripe_webhook(await request.body(), request.headers.get("Stripe-Signature", ""), _base_url(request))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid signature")
    if ev.session_id and ev.payment_status == "paid":
        c = await gateways.stripe_confirm(ev.session_id, _base_url(request))  # re-check amount with Stripe itself
        if c.paid and await db.payments.find_one({"order_id": ev.session_id, "provider": "stripe"}):
            await billing.mark_paid(ev.session_id, c.payment_id, c.method, "webhook")
    return {"status": "ok"}


@webhook_router.post("/billing/webhook/cashfree")
async def cashfree_webhook(request: Request):
    if not billing.gateway_configured("cashfree"):
        raise HTTPException(status_code=404)
    raw = await request.body()
    if not gateways.cashfree_signature_ok(raw, request.headers.get("x-webhook-timestamp", ""), request.headers.get("x-webhook-signature", "")):
        raise HTTPException(status_code=400, detail="Invalid signature")
    order_id = ((json.loads(raw).get("data") or {}).get("order") or {}).get("order_id")
    if order_id and await db.payments.find_one({"order_id": order_id, "provider": "cashfree"}):
        c = await gateways.cashfree_confirm(order_id)  # never trust the webhook body alone
        if c.paid:
            await billing.mark_paid(order_id, c.payment_id, c.method, "webhook")
    return {"status": "ok"}
