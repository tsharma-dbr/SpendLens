"""Hosted-checkout gateways for SpendLens Pro: Stripe, PayPal, Cashfree and Square.
Each gateway has start() -> where to send the buyer, and confirm() -> is the money really taken
(always asked of the provider itself, never taken from the browser). Razorpay lives in routers/billing.py."""

import base64
import hashlib
import hmac
import os
import uuid
from dataclasses import dataclass

import httpx
from fastapi import HTTPException

from lib.billing import GATEWAYS, PLAN_NAME, env

TIMEOUT = httpx.Timeout(25.0)


@dataclass
class Started:
    ref: str  # provider order / session / invoice id (stored as payments.order_id)
    redirect_url: str | None = None
    session_id: str | None = None  # Cashfree payment_session_id


@dataclass
class Confirmed:
    paid: bool
    payment_id: str = ""
    method: str | None = None
    status: str = ""


def _fail(provider: str, r: httpx.Response) -> HTTPException:
    return HTTPException(status_code=502, detail=f"{GATEWAYS[provider][0]} rejected the request ({r.status_code}) — check its saved keys")


def _major(provider: str) -> str:
    return f"{GATEWAYS[provider][2] / 100:.2f}"


# ---------------------------------------------------------------- Stripe (emergentintegrations)
def _stripe(webhook_base: str):
    from emergentintegrations.payments.stripe.checkout import StripeCheckout
    return StripeCheckout(api_key=env("STRIPE_API_KEY"), webhook_url=f"{webhook_base}api/webhook/stripe")


async def stripe_start(member: dict, origin: str, webhook_base: str) -> Started:
    from emergentintegrations.payments.stripe.checkout import CheckoutSessionRequest
    req = CheckoutSessionRequest(
        amount=float(GATEWAYS["stripe"][2] / 100), currency="usd",
        success_url=f"{origin}/billing?provider=stripe&ref={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{origin}/billing?provider=stripe&cancelled=1",
        metadata={"plan": "pro", "user_id": member["user_id"]},
    )
    s = await _stripe(webhook_base).create_checkout_session(req)
    return Started(ref=s.session_id, redirect_url=s.url)


async def stripe_confirm(ref: str, webhook_base: str) -> Confirmed:
    st = await _stripe(webhook_base).get_checkout_status(ref)
    ok = st.payment_status == "paid" and st.amount_total == GATEWAYS["stripe"][2] and (st.currency or "").lower() == "usd"
    return Confirmed(paid=ok, payment_id=ref, method="card", status=st.payment_status)


async def stripe_webhook(body: bytes, signature: str, webhook_base: str):
    return await _stripe(webhook_base).handle_webhook(body, signature)


# ---------------------------------------------------------------- PayPal (Orders v2 REST)
def _paypal_base() -> str:
    return "https://api-m.paypal.com" if env("PAYPAL_MODE").lower() == "live" else "https://api-m.sandbox.paypal.com"


async def _paypal_token(c: httpx.AsyncClient) -> str:
    r = await c.post(f"{_paypal_base()}/v1/oauth2/token", data={"grant_type": "client_credentials"},
                     auth=(env("PAYPAL_CLIENT_ID"), env("PAYPAL_CLIENT_SECRET")))
    if r.status_code != 200:
        raise _fail("paypal", r)
    return r.json()["access_token"]


async def paypal_start(member: dict, origin: str) -> Started:
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        h = {"Authorization": f"Bearer {await _paypal_token(c)}", "PayPal-Request-Id": uuid.uuid4().hex}
        r = await c.post(f"{_paypal_base()}/v2/checkout/orders", headers=h, json={
            "intent": "CAPTURE",
            "purchase_units": [{"reference_id": "spendlens-pro", "custom_id": member["user_id"], "description": PLAN_NAME,
                                "amount": {"currency_code": "USD", "value": _major("paypal")}}],
            "application_context": {"brand_name": "SpendLens", "user_action": "PAY_NOW", "shipping_preference": "NO_SHIPPING",
                                    "return_url": f"{origin}/billing?provider=paypal",
                                    "cancel_url": f"{origin}/billing?provider=paypal&cancelled=1"},
        })
    if r.status_code not in (200, 201):
        raise _fail("paypal", r)
    o = r.json()
    link = next((ln["href"] for ln in o.get("links", []) if ln.get("rel") in ("approve", "payer-action")), None)
    return Started(ref=o["id"], redirect_url=link)


def _paypal_completed(o: dict) -> Confirmed:
    caps = [cap for pu in o.get("purchase_units", []) for cap in (pu.get("payments") or {}).get("captures", [])]
    cap = next((x for x in caps if x.get("status") == "COMPLETED"), None)
    ok = bool(cap) and cap["amount"]["currency_code"] == "USD" and cap["amount"]["value"] == _major("paypal")
    return Confirmed(paid=ok, payment_id=(cap or {}).get("id", ""), method="paypal", status=o.get("status", ""))


async def paypal_confirm(ref: str) -> Confirmed:
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        h = {"Authorization": f"Bearer {await _paypal_token(c)}", "Content-Type": "application/json",
             "PayPal-Request-Id": f"capture-{ref}"}
        o = (await c.get(f"{_paypal_base()}/v2/checkout/orders/{ref}", headers=h)).json()
        if o.get("status") == "APPROVED":  # buyer approved on PayPal: take the money now
            r = await c.post(f"{_paypal_base()}/v2/checkout/orders/{ref}/capture", headers=h)
            if r.status_code in (200, 201):
                o = r.json()
            elif r.status_code == 422:  # already captured by an earlier confirm
                o = (await c.get(f"{_paypal_base()}/v2/checkout/orders/{ref}", headers=h)).json()
            else:
                raise _fail("paypal", r)
    return _paypal_completed(o)


# ---------------------------------------------------------------- Cashfree (PG Orders 2023-08-01)
def cashfree_mode() -> str:
    return "production" if env("CASHFREE_ENV").lower() == "production" else "sandbox"


def _cf_base() -> str:
    return "https://api.cashfree.com/pg" if cashfree_mode() == "production" else "https://sandbox.cashfree.com/pg"


def _cf_headers() -> dict:
    return {"x-api-version": "2023-08-01", "x-client-id": env("CASHFREE_APP_ID"),
            "x-client-secret": env("CASHFREE_SECRET_KEY"), "Content-Type": "application/json"}


async def cashfree_start(member: dict, origin: str) -> Started:
    order_id = f"sl_{uuid.uuid4().hex[:24]}"
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{_cf_base()}/orders", headers={**_cf_headers(), "x-idempotency-key": order_id}, json={
            "order_id": order_id, "order_amount": GATEWAYS["cashfree"][2] / 100, "order_currency": "INR",
            "order_note": PLAN_NAME,
            "customer_details": {"customer_id": member["user_id"].replace("user_", "u")[:50],
                                 "customer_name": member.get("name") or "SpendLens admin",
                                 "customer_email": member.get("email") or "billing@example.com",
                                 "customer_phone": "9999999999"},
            "order_meta": {"return_url": f"{origin}/billing?provider=cashfree&ref={order_id}"},
        })
    if r.status_code not in (200, 201):
        raise _fail("cashfree", r)
    return Started(ref=order_id, session_id=r.json()["payment_session_id"])


async def cashfree_confirm(ref: str) -> Confirmed:
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.get(f"{_cf_base()}/orders/{ref}", headers=_cf_headers())
    if r.status_code != 200:
        raise _fail("cashfree", r)
    o = r.json()
    ok = o.get("order_status") == "PAID" and round(float(o.get("order_amount", 0)) * 100) == GATEWAYS["cashfree"][2] \
        and o.get("order_currency") == "INR"
    return Confirmed(paid=ok, payment_id=str(o.get("cf_order_id", "")), method="cashfree", status=o.get("order_status", ""))


def cashfree_signature_ok(raw: bytes, timestamp: str, signature: str) -> bool:
    expected = base64.b64encode(hmac.new(env("CASHFREE_SECRET_KEY").encode(), timestamp.encode() + raw, hashlib.sha256).digest()).decode()
    return bool(signature) and hmac.compare_digest(expected, signature)


# ---------------------------------------------------------------- Square (the owner's connected account, invoice pay page)
SQ = "https://connect.squareup.com"
_sq_token: dict[str, str] = {}


async def _square_token(fresh: bool = False) -> str:
    if _sq_token.get("t") and not fresh:
        return _sq_token["t"]
    base = (env("INTEGRATION_PROXY_URL") or "https://integrations.emergentagent.com").rstrip("/")
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{base}/connectors/v2/access-token", headers={"Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}"},
                         json={"connection_id": env("SQUARE_CONNECTION_ID")})
    if r.status_code != 200:
        raise HTTPException(status_code=503, detail="Square is not connected — reconnect Square in the chat")
    _sq_token["t"] = r.json()["access_token"]
    return _sq_token["t"]


async def _sq(method: str, path: str, **kw) -> dict:
    for fresh in (False, True):
        h = {"Authorization": f"Bearer {await _square_token(fresh)}", "Square-Version": "2026-11-18", "Content-Type": "application/json"}
        async with httpx.AsyncClient(timeout=TIMEOUT) as c:
            r = await c.request(method, f"{SQ}{path}", headers=h, **kw)
        if r.status_code != 401:
            break
    if r.status_code >= 400:
        detail = ((r.json().get("errors") or [{}])[0].get("detail") if r.headers.get("content-type", "").startswith("application/json") else "")
        raise HTTPException(status_code=502, detail=f"Square: {detail or r.status_code}")
    return r.json()


async def square_start(member: dict) -> Started:
    loc_id = env("SQUARE_LOCATION_ID")
    if not loc_id:
        loc_id = (await _sq("GET", "/v2/merchants/me"))["merchant"]["main_location_id"]
    loc = (await _sq("GET", f"/v2/locations/{loc_id}"))["location"]
    if loc.get("currency") != "USD":
        raise HTTPException(status_code=409, detail=f"Square location uses {loc.get('currency')}; SpendLens Pro on Square is priced in USD")
    email = member.get("email") or ""
    found = (await _sq("POST", "/v2/customers/search", json={"query": {"filter": {"email_address": {"exact": email}}}, "limit": 1})).get("customers") if email else None
    cust = found[0] if found else (await _sq("POST", "/v2/customers", json={
        "idempotency_key": uuid.uuid4().hex, "given_name": member.get("name") or "SpendLens admin", "email_address": email or None}))["customer"]
    order = (await _sq("POST", "/v2/orders", json={"idempotency_key": uuid.uuid4().hex, "order": {
        "location_id": loc_id, "customer_id": cust["id"],
        "line_items": [{"name": PLAN_NAME, "quantity": "1", "base_price_money": {"amount": GATEWAYS["square"][2], "currency": "USD"}}]}}))["order"]
    from lib.dates import today_iso
    inv = (await _sq("POST", "/v2/invoices", json={"idempotency_key": uuid.uuid4().hex, "invoice": {
        "location_id": loc_id, "order_id": order["id"], "primary_recipient": {"customer_id": cust["id"]},
        "delivery_method": "SHARE_MANUALLY", "title": PLAN_NAME,
        "payment_requests": [{"request_type": "BALANCE", "due_date": today_iso(), "automatic_payment_source": "NONE"}],
        "accepted_payment_methods": {"card": True}}}))["invoice"]
    pub = (await _sq("POST", f"/v2/invoices/{inv['id'].replace(':', '%3A')}/publish", json={"version": inv["version"]}))["invoice"]
    return Started(ref=pub["id"], redirect_url=pub.get("public_url"))


async def square_confirm(ref: str) -> Confirmed:
    inv = (await _sq("GET", f"/v2/invoices/{ref.replace(':', '%3A')}"))["invoice"]
    paid = inv.get("status") == "PAID"
    return Confirmed(paid=paid, payment_id=inv.get("order_id", ""), method="square", status=inv.get("status", ""))
