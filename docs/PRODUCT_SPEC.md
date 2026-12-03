# SpendLens — Business Cost & Sustainability Advisor (Capstone Topic 6)

## What it does
Web app, installable as a standalone desktop/mobile app (PWA). It turns large company spend datasets into cost and carbon KPIs, flags unusual spend with visible formulas, compares two alternative actions per issue, and lets AI (Claude Sonnet 4.5 via the Emergent LLM key) explain findings and draft recommendations. A person then approves, edits or rejects each draft, and every decision is audit-logged.

## Auth (Emergent-managed Clerk: email + password and Google)
- Anyone can sign up at /sign-up; everyone who signs in shares the same workspace data. Signed-out visitors are sent to /sign-in (pages/AuthPage.tsx uses Clerk's <SignIn/>/<SignUp/>).
- Backend: backend/clerk_auth.py (require_user, /api/clerk/config, /api/__clerk prod relay). lib/auth.py: ROLES = [admin, member] (code), each person's role is in the `users` collection {user_id, email, name, role, env, created_at}, read from the DB on every request (current_member).
- Every datasets/analytics/advisor/exports route needs a signed-in user (router-level Depends(current_member) in server.py). Admin only: DELETE /datasets/{id}, DELETE /advisor/history, GET /users, PATCH /users/{id}/role.
- First admin: verified email in ADMIN_EMAIL (set to the workspace owner's email). If ADMIN_EMAIL is empty, the first non-test person to sign in becomes admin. Keep at least one admin (409).
- Frontend: components/auth/ClerkAuthProvider.tsx (dark Clerk theme), RequireAuth.tsx (registers getToken with lib/api.ts so every call sends Bearer; clears query cache + offline API cache when the person changes). Download links (<a href=/api/exports/...>) are authorised by Clerk's __session cookie.
- Reviewer name on Decisions defaults to the signed-in person's name (still editable).

## Payments (SpendLens Pro, one-time, whole workspace): Razorpay, Cashfree, Stripe, PayPal, Square
- Prices (server-side, lib/billing.py GATEWAYS): ₹3,999 INR on Razorpay + Cashfree; $49 USD on Stripe, PayPal, Square.
- A gateway is "configured" only when its keys exist: RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET; CASHFREE_APP_ID/CASHFREE_SECRET_KEY (+CASHFREE_ENV sandbox|production, default sandbox); STRIPE_API_KEY (the owner's own key — the shared platform placeholder `sk_test_emergent` does NOT count; Stripe's claimable sandbox is unavailable for India); PAYPAL_CLIENT_ID/PAYPAL_CLIENT_SECRET (+PAYPAL_MODE sandbox|live, default sandbox); SQUARE_CONNECTION_ID (+optional SQUARE_LOCATION_ID) from the Square connector. None are saved yet.
- require_pro (402) guards /advisor/chat, /recommendations/draft, /anomalies/{id}/explain, /exports/report.pdf|deck.pptx|workbook.xlsx — only once at least one gateway is configured; until then Pro features stay open.
- Flows (admin only to start; confirmation always asks the provider):
  - Razorpay: POST /billing/order → checkout.js modal → POST /billing/verify (HMAC signature + payment fetch: order, amount, captured).
  - Stripe (emergentintegrations): POST /billing/checkout {provider:"stripe", origin_url} → Stripe page → /billing?provider=stripe&ref={session} → POST /billing/confirm (paid + 4900 usd). Webhook /api/webhook/stripe.
  - PayPal (Orders v2): checkout → approve page → /billing?provider=paypal&token={order} → confirm captures the order server-side (COMPLETED, USD 49.00).
  - Cashfree (PG 2023-08-01): checkout returns payment_session_id → Cashfree JS SDK v3 redirect → /billing?provider=cashfree&ref={order} → confirm GET /orders/{id} (PAID, 3999 INR). Webhook /api/billing/webhook/cashfree (HMAC timestamp+body, then re-fetch).
  - Square (owner's connected account): creates customer + order + invoice (SHARE_MANUALLY) and publishes it → pay page opens in a new tab → "I've paid — check now" → confirm reads invoice status PAID. USD locations only.
- origin_url must match this app's host. payments docs {order_id(=provider ref), provider, amount(minor), currency, status created|paid|failed, user_id, user_name, method, created_at, paid_at, confirmed_via}. mark_paid is idempotent and sets settings{key: plan}.
- GET /billing → BillingStatus incl. gateways[] {id,name,currency,price,methods,configured,test_mode}; GET /billing/payments (admin).

## Seed data
- On backend startup, if no dataset is `ready`, the app auto-generates **"Northwind Group (sample)"** with 50,000 rows plus ~38 planted duplicates (≈50,030 rows) across 24 months ending last month. Generation is deterministic (seed 42), takes ~10 s, and becomes the active dataset.
- Planted issues: AWS spend spikes about 75% in the last 2 months, ~38 duplicate invoices (Professional Services, Hardware, Facilities), unused SaaS seats (Salesforce 220/128, Zoom 900/410, Adobe 150/62, Figma 80/31), short-haul flights under 600 km, and travel expenses over $5,000.
- Anomaly detection runs after each ingest and finds ~20-25 findings.

## Data model (Mongo collections)
- `datasets` {id, name, source sample|upload, status processing|ready|failed|deleted, row_count, total_spend, total_co2e_kg, date_min, date_max}
- `transactions` {dataset_id, txn_id, date YYYY-MM-DD, month, vendor, category, department, amount, description, invoice_no, seats_purchased, seats_used, travel_mode, distance_km, kwh, co2e_kg, scope}
- `jobs` (ingest progress), `anomalies` (per dataset: type, severity, amount_at_stake, co2e_kg, formula, inputs, evidence, ai_explanation)
- `recommendations` {status pending|approved|rejected, label ai_drafted|human_edited, ai_generated, stage planned|in_progress|done, target_savings, achieved_savings, roadmap{day_30,day_60,day_90}}
- `audit_log`, `chat_messages`, `settings` (key active_dataset)

## API (all under /api)
- auth: GET /clerk/config (public), GET /me, GET /users (admin), PATCH /users/{user_id}/role {role} (admin)
- datasets: GET /datasets, POST /datasets/active, POST /datasets/sample {rows 1k-250k}, POST /datasets/upload (multipart file), GET /jobs/{id}, GET /jobs, DELETE /datasets/{id}
- analytics (active dataset; filters start,end,category,department,vendor): GET /dashboard, GET /filters, GET /transactions (q, sort, order, page, page_size ≤200), GET /anomalies, POST /anomalies/recompute, POST /anomalies/{id}/explain (AI; returns 503 if the AI is down)
- scenarios: GET /scenarios (5 templates: saas, cloud, travel, energy, logistics), POST /scenarios/compute {template_id, params_a, params_b}
- advisor: POST /advisor/chat (SSE stream: data {delta}|{done,message}|{error}), GET/DELETE /advisor/history
- recommendations: POST /recommendations/draft {anomaly_id} or {template_id, option, params_a, params_b}; GET /recommendations; PUT /recommendations/{id} (edit → human_edited); POST /recommendations/{id}/decision {action approve|reject, reviewer, note}; PATCH /recommendations/{id}/progress {stage, achieved_savings, actor} (approved only, else 400); GET /audit
- exports: GET /exports/report.pdf, /exports/deck.pptx, /exports/workbook.xlsx, /exports/dataset.csv, /exports/capstone-overview.pdf; GET /capstone (4 sections, ≤50 words each)

## Frontend routes
/sign-in · /sign-up (public) · /users (admin, "People & Roles") · / dashboard · /transactions · /anomalies · /scenarios?t=<id> · /advisor · /decisions · /upload · /exports · /capstone

## Key flows
1. Raw data: upload CSV/XLSX → background job with progress → becomes the active dataset version.
2. Observation: dashboard KPIs and the anomaly radar (formula, inputs, severity, money at stake).
3. Two alternatives: scenario sliders → deterministic savings, CO₂, payback, best/expected/worst, risks; the higher score is recommended.
4. Recommendation: AI-drafted business case + 30-60-90 roadmap → approve/edit/reject → tracker (Planned → In progress → Done) with achieved vs target.

## Security controls (added after the security audit)
- Spreadsheet formula injection: in the CSV and XLSX exports, any text cell starting with = + - @ tab or CR gets a ' prefix (lib/safety.py safe_cell).
- In-memory rate limits (lib/safety.py rate_limit), keyed by the signed-in user id (not a spoofable IP header): AI routes (/advisor/chat, /recommendations/draft, /anomalies/{id}/explain) share 15 calls per 60 s; ingest (/datasets/upload, /datasets/sample) allows 6 per 600 s. Over the limit → 429 with a friendly detail and a Retry-After header.
- At most 2 ingest jobs can be queued or running at once (else 429 "Another import is still processing").
- CORS: allow_credentials=False; same-origin app, API auth is a Bearer token (or Clerk's same-site cookie for downloads).
- Service worker never caches /api/clerk, /api/__clerk, /api/me, /api/users or /sign-* pages.

## Submission pack
- `frontend/public/downloads/SpendLens_Submission_Pack.zip` (built from /tmp/pack scripts, also included in the zip under 07_Technical_Docs). The Capstone page has a "Full submission pack (ZIP)" button; the service worker skips /downloads/.

## Notes
- If the AI fails, drafts fall back to a deterministic template (`ai_generated=false`, badge "Template draft").
- The service worker (`public/sw.js`) caches the app shell and GET /api responses network-first, so views already loaded work offline.
