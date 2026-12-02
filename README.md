# SpendLens: Business Cost & Sustainability Advisor

SpendLens is the Topic 6 capstone project. It turns large, messy company spend data into cost and carbon KPIs. It flags unusual spend and shows the formula behind each finding. It compares two possible actions for each issue, and lets AI explain findings and draft recommendations, which people then review. It runs in the browser and can also be installed as a desktop or mobile app (PWA), with offline viewing.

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
| Sign-in & roles | Sign in with Google or email and password, through Clerk. Admins and members share one workspace; deleting data and managing people are admin-only. |
| Plan & billing | **SpendLens Pro** costs ₹3,999, paid once through Razorpay, and unlocks the AI features and executive exports. Until Razorpay keys are set, those features stay open to everyone. |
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
```

## Environment configuration
Real keys are **not** in this repository. Copy the example files and fill them in:
```bash
cp backend/.env.example backend/.env     # Mongo, Emergent LLM key, Clerk keys, ADMIN_EMAIL, Razorpay keys
cp frontend/.env.example frontend/.env   # no secrets needed
```

## Run locally
```bash
# Backend (needs MongoDB running)
cd backend && pip install -r requirements.txt && uvicorn server:app --reload --port 8001
# Frontend
cd frontend && yarn install && yarn dev   # http://localhost:3000; Vite sends /api requests to port 8001
```
On first start, the backend generates the 50,030-row Northwind sample. It's synthetic data, created with a fixed seed of 42, so it's the same every time.

## Tech & AI tools
FastAPI, Pydantic v2, MongoDB, pandas, ReportLab, python-pptx and openpyxl on the backend. React 19, TypeScript, TanStack Query, Recharts, Tailwind v4 and shadcn/ui on the frontend. The AI is Claude Sonnet 4.5 (Anthropic), accessed through `emergentintegrations` with the Emergent universal key. Sign-in uses Clerk; payments use Razorpay.

## Screenshots
| | |
|---|---|
| ![Anomaly formula](screenshots/web_application/06_anomaly_formula_and_ai_explanation.png) | ![Scenario simulator](screenshots/web_application/07_scenario_simulator_saas.png) |
| ![Advisor chat](screenshots/web_application/09_advisor_chat_grounded_answer.png) | ![Action tracker](screenshots/web_application/11_action_tracker_planned_inprogress_done.png) |
| ![Standalone desktop app](screenshots/standalone_desktop_app/01_dashboard.png) | ![Mobile app](screenshots/standalone_mobile_app/01_dashboard.png) |
| ![Sign in](screenshots/web_application/18_sign_in.png) | ![Plan & billing](screenshots/web_application/19_plan_and_billing.png) |

See `screenshots/` for the full step-by-step set (32 images).
