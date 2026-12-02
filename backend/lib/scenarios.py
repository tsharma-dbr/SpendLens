"""Deterministic two-option scenario engine. Each option = parameters + transparent formula."""

from lib.analytics import last_12m
from lib.db import db

CARBON_PRICE = 80.0  # internal $ per tonne CO2e, used only for ranking options

P = lambda key, label, lo, hi, step, default, unit: {  # noqa: E731
    "key": key, "label": label, "min": lo, "max": hi, "step": step, "default": default, "unit": unit}

TEMPLATES = {
    "saas": {
        "title": "SaaS licence waste", "issue": "Unused SaaS seats are billed every month.",
        "a": {"name": "Reclaim unused licences", "description": "Harvest inactive seats and right-size at renewal.",
              "params": [P("reclaim_pct", "Seats reclaimed", 0, 100, 5, 80, "%"),
                         P("impl_cost", "Implementation cost", 0, 50000, 1000, 5000, "$")],
              "risks": ["Teams lose access during peak hiring", "Renewal terms may block mid-term seat cuts"],
              "formula": "Savings = annual unused-seat cost × reclaim %; CO₂ = SaaS kg × (savings ÷ SaaS spend)",
              "best": 1.1, "worst": 0.7},
        "b": {"name": "Consolidate & renegotiate", "description": "Merge overlapping tools and renegotiate enterprise pricing.",
              "params": [P("discount_pct", "Negotiated discount", 0, 40, 1, 15, "%"),
                         P("impl_cost", "Migration cost", 0, 150000, 5000, 25000, "$")],
              "risks": ["Change-management effort and user pushback", "Vendor lock-in on a longer contract"],
              "formula": "Savings = annual SaaS spend × discount %; CO₂ = SaaS kg × discount %",
              "best": 1.3, "worst": 0.5},
    },
    "cloud": {
        "title": "Cloud cost spike", "issue": "Cloud spend jumped well above its trailing average.",
        "a": {"name": "Rightsize + reserved instances", "description": "Rightsize idle compute, buy 1-yr commitments.",
              "params": [P("optimisation_pct", "Optimisation achieved", 0, 40, 1, 22, "%"),
                         P("impl_cost", "FinOps effort", 0, 150000, 5000, 40000, "$")],
              "risks": ["Commitments become stranded if usage drops", "Engineering time diverted from roadmap"],
              "formula": "Savings = cloud spend × optimisation %; CO₂ = cloud kg × optimisation % × 0.9",
              "best": 1.2, "worst": 0.6},
        "b": {"name": "Renegotiate + green regions", "description": "Enterprise discount and move workloads to low-carbon regions.",
              "params": [P("discount_pct", "Enterprise discount", 0, 25, 1, 10, "%"),
                         P("green_pct", "Workloads moved to green regions", 0, 100, 5, 50, "%"),
                         P("impl_cost", "Migration cost", 0, 150000, 5000, 15000, "$")],
              "risks": ["Latency for users far from green regions", "Data-residency constraints"],
              "formula": "Savings = cloud spend × discount %; CO₂ = cloud kg × green % × 0.6",
              "best": 1.15, "worst": 0.7},
    },
    "travel": {
        "title": "Travel carbon & policy breaches", "issue": "Short-haul flights and over-limit travel expenses.",
        "a": {"name": "Rail-first policy (< 600 km)", "description": "Mandate rail for short trips where viable.",
              "params": [P("adoption_pct", "Policy adoption", 0, 100, 5, 70, "%"),
                         P("impl_cost", "Rollout cost", 0, 30000, 500, 3000, "$")],
              "risks": ["Longer door-to-door time for some routes", "Low adoption without enforcement"],
              "formula": "Savings = short-haul air spend × adoption % × 45%; CO₂ = short-haul air kg × adoption % × 0.78",
              "best": 1.15, "worst": 0.6},
        "b": {"name": "Virtual-first meetings", "description": "Cap non-client trips and equip rooms for video.",
              "params": [P("reduction_pct", "Trips avoided", 0, 50, 1, 20, "%"),
                         P("impl_cost", "Video-room kits", 0, 150000, 5000, 20000, "$")],
              "risks": ["Relationship impact on sales deals", "Hard to verify avoided trips"],
              "formula": "Savings = travel spend × trips avoided %; CO₂ = travel kg × trips avoided %",
              "best": 1.2, "worst": 0.5},
    },
    "energy": {
        "title": "Electricity emissions", "issue": "Grid electricity is the largest Scope 2 source.",
        "a": {"name": "Green energy tariff", "description": "Switch to a certified renewable tariff.",
              "params": [P("renewable_pct", "Renewable share", 0, 100, 5, 80, "%"),
                         P("premium_pct", "Tariff premium", 0, 15, 0.5, 5, "%"),
                         P("impl_cost", "Switching cost", 0, 20000, 500, 2000, "$")],
              "risks": ["Higher unit cost (no cash payback)", "Certificate quality and greenwashing scrutiny"],
              "formula": "Savings = −(electricity spend × premium % × renewable %); CO₂ = electricity kg × renewable % × 0.95",
              "best": 1.0, "worst": 1.3},
        "b": {"name": "Efficiency retrofit (LED / HVAC)", "description": "Cut consumption with LED, controls and HVAC upgrades.",
              "params": [P("usage_cut_pct", "Usage reduction", 0, 40, 1, 18, "%"),
                         P("impl_cost", "Capex", 0, 600000, 10000, 180000, "$")],
              "risks": ["Capex approval and installation disruption", "Savings depend on occupancy"],
              "formula": "Savings = electricity spend × usage cut %; CO₂ = electricity kg × usage cut %",
              "best": 1.2, "worst": 0.65},
    },
    "logistics": {
        "title": "Logistics vendor sprawl", "issue": "Shipping spend is split across several carriers.",
        "a": {"name": "Consolidate to one carrier", "description": "Tender volume to a single carrier for a volume discount.",
              "params": [P("discount_pct", "Volume discount", 0, 25, 1, 12, "%"),
                         P("impl_cost", "Tender & integration", 0, 80000, 2000, 10000, "$")],
              "risks": ["Single-supplier dependency", "Service-level gaps on some lanes"],
              "formula": "Savings = logistics spend × volume discount %; CO₂ = logistics kg × 5% (route optimisation)",
              "best": 1.15, "worst": 0.55},
        "b": {"name": "Renegotiate existing rates", "description": "Benchmark and renegotiate with current carriers.",
              "params": [P("discount_pct", "Rate reduction", 0, 15, 1, 6, "%"),
                         P("impl_cost", "Benchmarking cost", 0, 40000, 1000, 4000, "$")],
              "risks": ["Smaller savings than consolidation", "Carriers may add surcharges later"],
              "formula": "Savings = logistics spend × rate reduction %; CO₂ unchanged",
              "best": 1.1, "worst": 0.7},
    },
}


async def baselines(dataset_id: str) -> dict[str, dict]:
    saas = await last_12m(dataset_id, {"category": "SaaS"})
    unused = await db.anomalies.aggregate([
        {"$match": {"dataset_id": dataset_id, "type": "unused_seats"}},
        {"$group": {"_id": None, "s": {"$sum": "$amount_at_stake"}}}]).to_list(1)
    travel = await last_12m(dataset_id, {"category": "Travel"})
    short = await last_12m(dataset_id, {"travel_mode": "air", "distance_km": {"$lt": 600}})
    return {
        "saas": {"label": "SaaS (last 12 months)", **saas, "extra": {"unused_seat_cost": unused[0]["s"] if unused else 0}},
        "cloud": {"label": "Cloud (last 12 months)", **await last_12m(dataset_id, {"category": "Cloud"}), "extra": {}},
        "travel": {"label": "Travel (last 12 months)", **travel,
                   "extra": {"short_haul_spend": short["spend"], "short_haul_co2e_kg": short["co2e_kg"]}},
        "energy": {"label": "Electricity (last 12 months)",
                   **await last_12m(dataset_id, {"kwh": {"$gt": 0}}), "extra": {}},
        "logistics": {"label": "Logistics (last 12 months)", **await last_12m(dataset_id, {"category": "Logistics"}), "extra": {}},
    }


def _raw(tid: str, key: str, b: dict, p: dict) -> tuple[float, float]:
    s, c, x = b["spend"], b["co2e_kg"], b["extra"]
    g = lambda k: float(p.get(k, 0)) / 100  # noqa: E731
    if tid == "saas":
        if key == "a":
            sav = x["unused_seat_cost"] * g("reclaim_pct")
            return sav, (c * sav / s if s else 0)
        return s * g("discount_pct"), c * g("discount_pct")
    if tid == "cloud":
        if key == "a":
            return s * g("optimisation_pct"), c * g("optimisation_pct") * 0.9
        return s * g("discount_pct"), c * g("green_pct") * 0.6
    if tid == "travel":
        if key == "a":
            return x["short_haul_spend"] * g("adoption_pct") * 0.45, x["short_haul_co2e_kg"] * g("adoption_pct") * 0.78
        return s * g("reduction_pct"), c * g("reduction_pct")
    if tid == "energy":
        if key == "a":
            return -(s * g("premium_pct") * g("renewable_pct")), c * g("renewable_pct") * 0.95
        return s * g("usage_cut_pct"), c * g("usage_cut_pct")
    if key == "a":
        return s * g("discount_pct"), c * 0.05
    return s * g("discount_pct"), 0.0


def compute_option(tid: str, key: str, b: dict, params: dict) -> dict:
    spec = TEMPLATES[tid][key]
    p = {d["key"]: params.get(d["key"], d["default"]) for d in spec["params"]}
    sav, co2 = _raw(tid, key, b, p)
    cost = float(p.get("impl_cost", 0))
    payback = round(cost / (sav / 12), 1) if sav > 0 else None
    net3 = sav * 3 - cost
    score = net3 + co2 * 3 / 1000 * CARBON_PRICE
    best, worst = sav * spec["best"], sav * spec["worst"]
    if sav < 0:
        best, worst = sav * spec["best"], sav * spec["worst"]  # premium: worst = higher cost
    return {
        "annual_savings": round(sav, 2), "carbon_reduction_kg": round(co2, 2), "implementation_cost": round(cost, 2),
        "payback_months": payback, "net_3yr": round(net3, 2),
        "best": round(max(best, worst), 2), "expected": round(sav, 2), "worst": round(min(best, worst), 2),
        "score": round(score, 2),
    }


SCORE_FORMULA = f"Score = (annual savings × 3 − implementation cost) + (CO₂ kg × 3 ÷ 1000 × ${CARBON_PRICE:.0f}/t internal carbon price)"


def compute(tid: str, b: dict, params_a: dict, params_b: dict) -> dict:
    a = compute_option(tid, "a", b, params_a)
    bb = compute_option(tid, "b", b, params_b)
    return {"template_id": tid, "a": a, "b": bb, "recommended": "a" if a["score"] >= bb["score"] else "b",
            "score_formula": SCORE_FORMULA}


def template_view(tid: str, b: dict) -> dict:
    t = TEMPLATES[tid]

    def opt(k):
        o = t[k]
        return {"key": k, "name": o["name"], "description": o["description"], "params": o["params"],
                "risks": o["risks"], "formula": o["formula"]}

    return {"id": tid, "title": t["title"], "issue": t["issue"], "baseline": b, "option_a": opt("a"), "option_b": opt("b")}
