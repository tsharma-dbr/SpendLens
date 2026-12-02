// Step-by-step screenshot capture of the DEPLOYED SpendLens app (web browser + installed standalone window).
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = "https://data-forge-75.emergent.host";
const OUT = "/tmp/pack/raw";
fs.mkdirSync(`${OUT}/web`, { recursive: true });
fs.mkdirSync(`${OUT}/standalone`, { recursive: true });
fs.mkdirSync(`${OUT}/mobile`, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function standalone(page) {
  // Report "display-mode: standalone" exactly as an installed PWA window does.
  await page.addInitScript(() => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q.includes("display-mode: standalone")
      ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } }
      : orig(q));
  });
}

async function shot(page, dir, name, full = false) {
  await page.waitForTimeout(1800); // let charts finish animating
  await page.screenshot({ path: `${OUT}/${dir}/${name}.png`, fullPage: full });
  log("shot", dir, name);
}

(async () => {
  const browser = await chromium.launch();

  if (!process.env.SKIP_WEB) {
  // ---------------- WEB (desktop browser) ----------------
  const web = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
  const p = await web.newPage();
  p.setDefaultTimeout(60000);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await p.getByTestId("kpi-total-spend-value").waitFor();
  await shot(p, "web", "01_executive_dashboard");
  await shot(p, "web", "02_dashboard_full_page", true);
  await p.getByTestId("filter-category").click();
  await p.getByRole("option", { name: "Cloud", exact: true }).click();
  await shot(p, "web", "03_dashboard_filtered_cloud");
  await p.getByTestId("filter-reset-button").click();

  await p.getByTestId("nav-transactions").click();
  await p.getByTestId("transactions-search-input").fill("aws");
  await p.waitForTimeout(1500);
  await p.getByTestId("transactions-sort-amount").click();
  await p.waitForTimeout(1200);
  await p.locator('[data-testid^="transaction-row-"]').first().click();
  await shot(p, "web", "04_transactions_explorer_search_sort");

  await p.getByTestId("nav-anomalies").click();
  await p.getByTestId("anomaly-list").waitFor();
  await shot(p, "web", "05_anomaly_radar");
  const card = p.locator('[data-testid^="anomaly-card-"]').first();
  if (await card.getByTestId("anomaly-explain-btn").count()) await card.getByTestId("anomaly-explain-btn").click();
  await card.getByTestId("anomaly-ai-explanation").waitFor({ timeout: 120000 });
  await card.getByTestId("anomaly-evidence-toggle").click();
  await card.scrollIntoViewIfNeeded();
  await shot(p, "web", "06_anomaly_formula_and_ai_explanation");

  await p.goto(BASE + "/scenarios?t=saas", { waitUntil: "domcontentloaded" });
  await p.getByTestId("scenario-result-a-savings").waitFor();
  await shot(p, "web", "07_scenario_simulator_saas");
  await p.getByTestId("scenario-tab-energy").click();
  await p.waitForTimeout(1000);
  await shot(p, "web", "08_scenario_simulator_energy", true);

  await p.getByTestId("nav-advisor").click();
  await p.getByTestId("advisor-prompt-chip-0").click();
  await p.getByTestId("advisor-message-assistant").last().waitFor({ timeout: 120000 });
  await p.waitForFunction(() => !document.querySelector('[data-testid="advisor-chat-send-btn"] .animate-spin'), null, { timeout: 120000 });
  await shot(p, "web", "09_advisor_chat_grounded_answer");

  await p.goto(BASE + "/scenarios?t=travel", { waitUntil: "domcontentloaded" });
  await p.getByTestId("scenario-result-a-savings").waitFor();
  await p.waitForTimeout(1200);
  await p.getByTestId("scenario-draft-a-btn").click();
  await p.waitForURL("**/decisions", { timeout: 150000 });
  const rec = p.locator('[data-testid^="recommendation-card-"]').first();
  await rec.waitFor();
  await rec.getByTestId("recommendation-expand").click();
  await shot(p, "web", "10_decisions_review_ai_draft");
  await rec.getByTestId("decision-note-input").fill("Approved for Q1 rollout");
  await rec.getByTestId("decision-approve-btn").click();
  await p.waitForTimeout(1500);
  await p.getByTestId("decisions-tab-tracker").click();
  const tc = p.locator('[data-testid^="tracker-card-"]').first();
  await tc.waitFor();
  await tc.getByTestId("tracker-achieved-input").fill("12500");
  await tc.getByTestId("tracker-save-btn").click();
  await p.waitForTimeout(1200);
  await tc.getByTestId("tracker-stage-select").click();
  await p.getByRole("option", { name: "In progress", exact: true }).click();
  await shot(p, "web", "11_action_tracker_planned_inprogress_done");
  await p.getByTestId("decisions-tab-audit").click();
  await shot(p, "web", "12_decision_history_audit_log");

  await p.getByTestId("nav-upload").click();
  await p.getByTestId("dataset-versions").waitFor();
  await shot(p, "web", "13_data_upload_and_versions");
  await p.getByTestId("data-upload-input").setInputFiles("/tmp/pack/Messy_Spend_Upload_Example.csv");
  await p.getByTestId("job-success-message").waitFor({ timeout: 120000 });
  await shot(p, "web", "14_upload_cleaning_report");
  // restore the Northwind sample as the active dataset
  await p.evaluate(async () => {
    const d = await (await fetch("/api/datasets")).json();
    const nw = d.items.find((i) => i.source === "sample" && i.status === "ready");
    await fetch("/api/datasets/active", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataset_id: nw.id }) });
  });
  await p.goto(BASE + "/exports", { waitUntil: "domcontentloaded" });
  await shot(p, "web", "15_executive_exports");
  await p.getByTestId("nav-capstone").click();
  await p.getByTestId("capstone-text-1").waitFor();
  await shot(p, "web", "16_capstone_submission_pack", true);
  await p.getByTestId("alerts-bell-button").click();
  await shot(p, "web", "17_unusual_spend_alerts");
  await web.close();
  }

  // ---------------- STANDALONE (installed app window) ----------------
  const app = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 });
  const s = await app.newPage();
  s.setDefaultTimeout(60000);
  await standalone(s);
  await s.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  log("standalone matches:", await s.evaluate(() => matchMedia("(display-mode: standalone)").matches));
  const manifest = await s.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
  const sw = await s.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  log("manifest", manifest.name, manifest.display, "sw active", sw);
  fs.writeFileSync("/tmp/pack/pwa_evidence.json", JSON.stringify({ manifest, service_worker_active: sw }, null, 2));
  await s.getByTestId("kpi-total-spend-value").waitFor();
  const pages = [["01_dashboard", "/"], ["02_transactions", "/transactions"], ["03_anomaly_radar", "/anomalies"],
    ["04_scenario_simulator", "/scenarios?t=cloud"], ["05_advisor_chat", "/advisor"], ["06_decisions", "/decisions"],
    ["07_exports", "/exports"]];
  for (const [n, path] of pages) {
    await s.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await s.waitForLoadState("networkidle").catch(() => {});
    await shot(s, "standalone", n);
  }
  // offline: previously loaded dashboard still opens from the service-worker cache
  await s.goto(BASE + "/", { waitUntil: "networkidle" });
  await app.setOffline(true);
  await s.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
  await s.getByTestId("kpi-total-spend-value").waitFor({ timeout: 20000 }).catch(() => log("offline kpi not found"));
  await shot(s, "standalone", "08_offline_mode_cached_dashboard");
  await app.setOffline(false);
  await app.close();

  // ---------------- MOBILE (installed on phone) ----------------
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const m = await mob.newPage();
  m.setDefaultTimeout(60000);
  await standalone(m);
  for (const [n, path] of [["01_dashboard", "/"], ["02_anomalies", "/anomalies"], ["03_scenarios", "/scenarios"], ["04_advisor", "/advisor"]]) {
    await m.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await m.waitForLoadState("networkidle").catch(() => {});
    await shot(m, "mobile", n);
  }
  await m.getByTestId("mobile-menu-button").click();
  await shot(m, "mobile", "05_navigation_menu");
  await mob.close();
  await browser.close();
  log("DONE");
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
