# SpendLens: Business Cost & Sustainability Advisor (Capstone Topic 6)

## What it is
A polished, presentation-grade app that turns large, changing company spend data into KPIs, unusual-spend alerts, savings and carbon scenarios, and a recommendation that a person reviews and approves.
It runs on the web and can be installed as a standalone app. AI explains the numbers, while every calculation stays transparent and repeatable, as Topic 6 requires.

## Who it's for
- Finance, operations and sustainability leads looking for cost and carbon savings.
- Capstone evaluators. The app follows the Topic 6 demo path, raw data → observation → two alternative actions → recommendation, and it covers every optional extension listed in the guidelines.

## Decisions made (user skipped clarification, so these are defaults)
- **Topic:** #6, Business Cost & Sustainability Advisor. Of the six topics, it is the strongest fit for large, changing datasets.
- **Standalone:** the app can be installed from the browser, with its own window and icon, and opens dashboards and reports already loaded without internet. Uploading data and the AI features need a connection.
- **AI:** Claude Sonnet 4.5 through the Emergent LLM key, so you don't need your own key. AI explains and drafts but never changes the numbers.
- **No login.** There is one shared workspace, which keeps the demo simple.
- **Sample data:** a built-in synthetic company, "Northwind Group", with about 50,000 spend transactions over 24 months. It covers SaaS, cloud, travel, marketing, vendors and energy, includes carbon estimates, and has realistic issues planted in it for the demo to find.

## Core features and experience
1. **Data upload:** import CSV or Excel files with 100k+ rows. Processing runs in the background with a progress bar. Column names are matched automatically, and messy data such as mixed date formats, currency symbols and blank cells is cleaned up. Bad rows are reported and skipped, never crashing the upload. Each upload becomes a dataset version you can switch between.
2. **KPI dashboard:**
   - Total spend and month-over-month change.
   - Spend by category, department and vendor, plus top vendors and cost per employee.
   - Carbon (kg CO₂e) and carbon intensity per $1k spent.
   - Filters for date range, category, department and vendor. The dashboard stays fast on large data.
3. **Transactions explorer:** a table that pages, sorts and searches on the server, so very large datasets never overload the browser.
4. **Unusual-spend detector:** flags vendor spend spikes, duplicate payments, unused SaaS seats and spending that breaks policy. Each flag shows the exact formula and numbers behind it, a severity level and the estimated money at stake. Flags also appear as in-app alerts.
5. **Scenario comparison:** pick an issue and compare two responses side by side, such as consolidating vendors versus renegotiating, or a green energy tariff versus cutting usage. Sliders adjust the assumptions, and the app shows savings, carbon impact and payback time. A sensitivity range shows best, expected and worst cases, and key risks are listed.
6. **AI advisor:**
   - Ask questions about your data in plain English. Answers are based on the calculated figures and show the numbers they used.
   - Each flagged issue comes with an AI explanation.
   - It drafts a business-case recommendation and a 30-60-90 day roadmap.
7. **Human review and tracking:**
   - Approve, edit or reject each recommendation. AI-drafted and human-approved content are clearly labelled.
   - Every decision is recorded in a history log.
   - Approved actions are tracked through Planned → In progress → Done, with savings achieved compared against the target.
8. **Executive outputs:**
   - A one-click management report you can download as PDF or print.
   - An executive slide deck (PPTX).
   - An Excel export of the KPIs and anomalies.
9. **Capstone submission pack:** an in-app page with ready-to-use text for the submission form, each section within the 50-word limit:
   - project description
   - problem/opportunity statement
   - AI tools used
   - outcomes and benefits

   It also produces a 2–3 slide Project Overview PDF and lets you download the sample dataset, so screenshots and project files are easy to collect.

## Phase 1: what gets built now
Everything listed under Core features is built now. The sample company is preloaded so the full demo works on first open. Friendly empty, loading and error states throughout mean bad files, empty filters or AI timeouts never break the app.
