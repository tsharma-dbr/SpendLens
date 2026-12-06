# SpendLens: Business Cost & Sustainability Advisor

[Watch the SpendLens executive film](submissions/SpendLens_Project_Film.mp4). In 40 seconds, a leadership team weighs savings, estimated emissions and payback before deciding whether to renew a contract.

**Batch 5 submission, Project 06.** The [final report](submissions/SpendLens_Final_Report_Live_Verified_2026-12-06.pdf#page=29) gives the submission form on page 29 and checklist on page 30. The project development tools were Emergent.AI and ChatGPT 6.2 Astra.

**Primary electricity dataset.** The signed-in home page opens [EPA eGRID2023](docs/EGRID_PRIMARY.md). Open **Spend dashboard** for procurement analysis.

SpendLens is the Topic 6 capstone project. It turns large, messy company spend data into cost and carbon KPIs. It flags unusual spend and shows the formula behind each finding. It compares two possible actions for each issue, and lets AI explain findings and draft recommendations, which people then review. It runs in the browser and can also be installed as a desktop or mobile app (PWA). Mobile analysis requires an online Clerk session.

- **Live app:** https://zenitho.org
- **Main dataset:** `datasets/Northwind_Group_sample_50030_rows.csv`, with 50,030 transactions from Nov 2024 to Oct 2026 (about $96.0M of spend and 31,359 t CO₂e).

![Executive dashboard](screenshots/web_application/01_executive_dashboard.png)

## Features
| Area | What it does |
|---|---|
| Data upload | Imports CSV or Excel files of 100k+ rows in the background, with a progress bar. It maps columns automatically, cleans messy values, reports rows it couldn't use, and keeps each upload as a separate dataset version. |
| Executive dashboard | Shows spend, month-over-month change, spend by category, department and vendor, cost per employee, CO₂e, and carbon per $1k of spend. Every view can be filtered. |
| Transactions explorer | Searches, sorts and pages through transactions on the server, so very large datasets stay fast. |
| Anomaly radar | Flags vendor spend spikes, duplicate payments, unused SaaS seats and spending that breaks policy. Each finding shows its formula, the numbers behind it, a severity and the money at stake. |
| Scenario simulator | Compares two alternatives for each issue (SaaS, cloud, travel, energy, logistics). It shows savings, CO₂ impact, payback, best, expected and worst cases, and risks. |
| AI advisor | Claude Sonnet 4.5, through the Emergent LLM key. Its answers use only the figures SpendLens has calculated; it explains and drafts but never changes the numbers. |
| Decisions & actions | People approve, edit or reject each AI draft. Approved items move through Planned → In progress → Done and track savings achieved against the target. Every decision is recorded in an audit log. |
| Executive exports | Management report (PDF), slide deck (PPTX), KPI workbook (XLSX), dataset CSV, and the capstone overview PDF. |
| Sign-in & roles | Sign in with Google or email and password, through Clerk. Admins invite colleagues as members through People & Roles. Managing people and deleting datasets require an administrator. |
| Plan & billing | **SpendLens Pro** is a one-time payment that unlocks the AI features and executive exports for the whole workspace. It costs ₹3,999 through **Razorpay** or **Cashfree**, or $49 through **Stripe**, **PayPal** or **Square**. Every payment is confirmed with the provider itself before Pro is applied. Until a gateway is set up, those features stay open to everyone. |
| Security | Usage limits per person, protection against harmful formulas in spreadsheet exports, upload size and type limits, and safe database searches. |

## Repository layout
```
backend/     FastAPI + MongoDB (motor). routers/ hold the API routes, lib/ the logic, models/ the Pydantic schemas
frontend/    Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui (pages/, components/, lib/)
datasets/    Northwind sample (50,030 rows), the anomalies found in it, a messy upload example, emission factors
screenshots/ web_application/, standalone_desktop_app/, standalone_mobile_app/
docs/        Product spec, user manual (PDF), capstone presentation (PPTX), app-generated exports,
             security audit summary, build plan, design guidelines, developer template notes
tests/       Playwright end-to-end setup and the screenshot capture script
test_reports/ Automated UI test report (iteration_1.json)
```

## Architecture
```
Browser / installed PWA (React 19 + Vite)
   │  pages/  →  lib/hooks.ts (TanStack Query)  →  lib/api.ts (typed fetch, adds the Clerk Bearer token)
   │  relative /api/* requests (the Vite dev server forwards them to :8001)
   ▼
FastAPI (backend/server.py)   one api_router mounted at /api
   ├─ clerk_auth.py           /api/clerk/config, /api/__clerk relay, require_user (token check)
   ├─ lib/auth.py             current_member (role read from Mongo on every request), require_role("admin")
   ├─ lib/safety.py           usage limits per person, protection against spreadsheet formulas, upload limits
   ├─ lib/billing.py          require_pro (402) → Pro-only routes; price kept on the server
   ├─ routers/datasets.py     upload (background job), versions, active dataset, transactions (pages, search, sort)
   ├─ routers/analytics.py    dashboard KPIs, anomalies (+ AI explanation), scenarios
   ├─ routers/advisor.py      AI chat (streamed), AI-drafted recommendations, decisions, actions, audit log
   ├─ routers/exports.py      PDF report, PPTX deck, XLSX workbook, CSV, capstone overview PDF, submission text
   ├─ routers/users.py        /me, admin People & Roles
   └─ routers/billing.py      gateway checkout / confirm (Razorpay, Cashfree, Stripe, PayPal, Square) + webhooks; lib/gateways.py
        │
        ├─ lib/ingest.py      column mapping, cleaning, row errors, batched inserts (100k+ rows)
        ├─ lib/analytics.py   KPIs and anomaly detectors (spikes, duplicates, unused seats, policy breaches)
        ├─ lib/scenarios.py   savings, CO₂, payback, best/expected/worst cases
        ├─ lib/carbon.py      spend- and activity-based emission factors (datasets/Emission_Factors.csv)
        ├─ lib/datagen.py     the 50,030-row "Northwind Group" synthetic sample (seed 42)
        ├─ lib/llm.py         Claude wrapper (AI explains figures; it never calculates them)
        └─ lib/reports.py     PDF, PPTX and XLSX builders
        ▼
MongoDB  collections: datasets, transactions, jobs, anomalies, recommendations, decisions, actions,
                      audit_log, chat_messages, settings, users, payments
```
How data moves through the app: an upload is cleaned and stored as a new **dataset version**, then the selected (active) version feeds the dashboard, anomalies and scenarios. AI drafts a recommendation from the calculated figures, a person approves, edits or rejects it, and approved actions are tracked against their savings targets. Exports read the same figures.

The detailed specification (data model, every endpoint, all flows) is in **`docs/PRODUCT_SPEC.md`**.

## Configuration
```bash
cp backend/.env.example backend/.env      # set MONGO_URL, DB_NAME, CORS_ORIGINS (required)
cp frontend/.env.example frontend/.env    # optional, contains no secrets
```
| Setting | Needed for | If left blank |
|---|---|---|
| `MONGO_URL`, `DB_NAME`, `CORS_ORIGINS` | everything | the backend won't start |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | sign-in; every workspace route needs a signed-in person | the app shows "sign-in unavailable"; the API answers 503 |
| `ADMIN_EMAIL` | the first admin | new sign-ins receive Member access |
| `EMERGENT_LLM_KEY` | AI chat, explanations, AI drafts | AI routes answer 503; all numbers still work |
| `RAZORPAY_*`, `CASHFREE_*`, `STRIPE_API_KEY`, `PAYPAL_*`, `SQUARE_CONNECTION_ID` | SpendLens Pro payments, one gateway per group | that gateway shows "Not set up"; with none set, Pro features stay open to everyone |

## Run instructions (verified, see [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md))
Needs: Python 3.11, Node 20+ (verified on Node 24) with yarn 1.22, and MongoDB 7 running locally.

**Backend**
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/   # emergentintegrations comes from this index
cp .env.example .env            # then fill in at least MONGO_URL / DB_NAME / CORS_ORIGINS
uvicorn server:app --reload --port 8001
curl http://localhost:8001/api/clerk/config     # → {"enabled":false,...} until the Clerk keys are set
```
On first start, the backend builds the **Northwind Group (sample)** dataset (50,030 rows, about 30 s). The same rows are in `datasets/Northwind_Group_sample_50030_rows.csv`, which you can also upload on the Data Upload page.

**Frontend**
```bash
cd frontend
yarn install --frozen-lockfile
yarn dev            # http://localhost:3000; /api is forwarded to http://localhost:8001
yarn typecheck      # tsc -b --noEmit
yarn lint           # oxlint
yarn build          # production build into frontend/dist
```

**Tests**
```bash
# Backend API tests run against the running backend (BACKEND_URL, default http://localhost:8001).
# They sign in as an admin: provide a Clerk session token, or create the Clerk test users with
#   CLERK_TEST_PASSWORD=<choose one> python backend/tests/clerk_tokens.py
cd backend && SPENDLENS_TEST_TOKEN=<admin session token> pytest tests
```
The bundle's `backend/tests/conftest.py` adds this token to every test request. The checks were written before sign-in existed and returned 401 without it.

## Docs
- [`docs/PRODUCT_SPEC.md`](docs/PRODUCT_SPEC.md): the data model, every endpoint, the main flows, and sign-in and roles
- [`docs/AI_PROMPTS.md`](docs/AI_PROMPTS.md): the three AI prompts, word for word, and how each is put together
- [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md): install, build and test results
- [`docs/SECURITY_AUDIT_2026-12-02.md`](docs/SECURITY_AUDIT_2026-12-02.md): the latest security audit
- `docs/SpendLens_User_Manual.pdf`, `docs/presentation/`, `docs/app_generated_exports/`, and the automated UI test report in `test_reports/`

## Known issue at export time
The AI model id in `backend/lib/llm.py` (`claude-sonnet-4-5-20250929`) is **no longer served upstream**, so AI explanations and chat currently return 503 "AI advisor unavailable". AI drafts fall back to a draft built from the same facts. All calculations, dashboards, scenarios and exports are unaffected. To fix it, change `MODEL` to a currently served Claude model. It wasn't changed in this bundle because app behaviour was to stay the same.

## Screenshots
| | |
|---|---|
| ![Anomaly formula](screenshots/web_application/06_anomaly_formula_and_ai_explanation.png) | ![Scenario simulator](screenshots/web_application/07_scenario_simulator_saas.png) |
| ![Advisor chat](screenshots/web_application/09_advisor_chat_grounded_answer.png) | ![Action tracker](screenshots/web_application/11_action_tracker_planned_inprogress_done.png) |
| ![Standalone desktop app](screenshots/standalone_desktop_app/01_dashboard.png) | ![Mobile app](screenshots/standalone_mobile_app/01_dashboard.png) |
| ![Sign in](screenshots/web_application/18_sign_in.png) | ![Plan & billing](screenshots/web_application/19_plan_and_billing.png) |

See `screenshots/` for the full step-by-step set (32 images).

## Member invitations and mobile sign-in

Set up the owner, invite a colleague and run the access tests using the [member access guide](docs/MEMBER_ACCESS.md).

## Social profiles

Open **Social profiles** in the signed-in workspace to find project accounts. Administrators can add or remove links under **Manage links**. See the [social profile guide](docs/SOCIAL_PROFILES.md).
