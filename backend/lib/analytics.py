"""Deterministic analytics: KPI aggregation, transaction queries and anomaly detection."""

import re
from collections import defaultdict

from lib.datagen import EMPLOYEES
from lib.db import db
from lib.workspace import new_id, now_iso

POLICY_TRAVEL_LIMIT = 5000.0
SHORT_HAUL_KM = 600
SPIKE_THRESHOLD = 0.25
SEAT_UTIL_TARGET = 0.80


def build_match(dataset_id: str, start: str | None = None, end: str | None = None, category: str | None = None,
                department: str | None = None, vendor: str | None = None) -> dict:
    m: dict = {"dataset_id": dataset_id}
    if start or end:
        m["date"] = {}
        if start:
            m["date"]["$gte"] = start
        if end:
            m["date"]["$lte"] = end
    if category:
        m["category"] = category
    if department:
        m["department"] = department
    if vendor:
        m["vendor"] = vendor
    return m


def _pct(cur: float, prev: float) -> float | None:
    return round((cur - prev) / prev * 100, 2) if prev else None


async def dashboard(dataset_id: str, match: dict) -> dict:
    res = await db.transactions.aggregate([
        {"$match": match},
        {"$facet": {
            "totals": [{"$group": {"_id": None, "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"},
                                   "n": {"$sum": 1}, "vendors": {"$addToSet": "$vendor"}}},
                       {"$project": {"spend": 1, "co2": 1, "n": 1, "vendors": {"$size": "$vendors"}}}],
            "months": [{"$group": {"_id": "$month", "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"}}},
                       {"$sort": {"_id": 1}}],
            "categories": [{"$group": {"_id": "$category", "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"}}},
                           {"$sort": {"spend": -1}}],
            "departments": [{"$group": {"_id": "$department", "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"}}},
                            {"$sort": {"spend": -1}}],
            "scopes": [{"$group": {"_id": "$scope", "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"}}},
                       {"$sort": {"_id": 1}}],
            "vendors": [{"$group": {"_id": "$vendor", "spend": {"$sum": "$amount"}, "co2": {"$sum": "$co2e_kg"},
                                    "category": {"$first": "$category"}}},
                        {"$sort": {"spend": -1}}, {"$limit": 25}],
        }},
    ], allowDiskUse=True).to_list(1)
    f = res[0]
    t = f["totals"][0] if f["totals"] else {"spend": 0, "co2": 0, "n": 0, "vendors": 0}
    months = [{"month": m["_id"], "spend": round(m["spend"], 2), "co2e_kg": round(m["co2"], 2)} for m in f["months"]]
    cur = months[-1]["spend"] if months else 0
    prev = months[-2]["spend"] if len(months) > 1 else 0
    spend, co2 = t["spend"], t["co2"]

    def rows(items):
        return [{"name": i["_id"] or "Unknown", "spend": round(i["spend"], 2), "co2e_kg": round(i["co2"], 2),
                 "share": round(i["spend"] / spend * 100, 2) if spend else 0} for i in items]

    vendors = rows(f["vendors"])
    cum = 0.0
    for v, raw in zip(vendors, f["vendors"]):
        cum += v["spend"]
        v["cumulative_share"] = round(cum / spend * 100, 2) if spend else 0
        v["category"] = raw.get("category") or ""

    anomalies = await db.anomalies.aggregate([
        {"$match": {"dataset_id": dataset_id, "status": "open"}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "stake": {"$sum": "$amount_at_stake"},
                    "high": {"$sum": {"$cond": [{"$in": ["$severity", ["critical", "high"]]}, 1, 0]}}}},
    ]).to_list(1)
    a = anomalies[0] if anomalies else {"n": 0, "stake": 0, "high": 0}
    recs = await db.recommendations.aggregate([
        {"$match": {"status": "approved"}},
        {"$group": {"_id": None, "target": {"$sum": "$target_savings"}, "achieved": {"$sum": "$achieved_savings"}}},
    ]).to_list(1)
    r = recs[0] if recs else {"target": 0, "achieved": 0}
    n_months = max(len(months), 1)
    return {
        "total_spend": round(spend, 2),
        "total_co2e_kg": round(co2, 2),
        "transaction_count": t["n"],
        "vendor_count": t["vendors"],
        "latest_month": months[-1]["month"] if months else None,
        "latest_month_spend": round(cur, 2),
        "mom_change_pct": _pct(cur, prev),
        "carbon_intensity_per_1k": round(co2 / (spend / 1000), 2) if spend else 0,
        "cost_per_employee": round(spend / EMPLOYEES, 2),
        "monthly_cost_per_employee": round(spend / EMPLOYEES / n_months, 2),
        "employees": EMPLOYEES,
        "open_anomalies": a["n"],
        "high_risk_anomalies": a["high"],
        "amount_at_stake": round(a["stake"], 2),
        "savings_target": round(r["target"], 2),
        "savings_achieved": round(r["achieved"], 2),
        "by_month": months,
        "by_category": rows(f["categories"]),
        "by_department": rows(f["departments"]),
        "by_scope": rows(f["scopes"]),
        "top_vendors": vendors,
    }


async def filter_options(dataset_id: str) -> dict:
    res = await db.transactions.aggregate([
        {"$match": {"dataset_id": dataset_id}},
        {"$facet": {
            "categories": [{"$group": {"_id": "$category"}}, {"$sort": {"_id": 1}}],
            "departments": [{"$group": {"_id": "$department"}}, {"$sort": {"_id": 1}}],
            "vendors": [{"$group": {"_id": "$vendor", "s": {"$sum": "$amount"}}}, {"$sort": {"s": -1}}, {"$limit": 300}],
            "range": [{"$group": {"_id": None, "min": {"$min": "$date"}, "max": {"$max": "$date"}}}],
        }},
    ]).to_list(1)
    f = res[0]
    rng = f["range"][0] if f["range"] else {"min": None, "max": None}
    return {
        "categories": [c["_id"] for c in f["categories"] if c["_id"]],
        "departments": [c["_id"] for c in f["departments"] if c["_id"]],
        "vendors": sorted(c["_id"] for c in f["vendors"] if c["_id"]),
        "date_min": rng["min"], "date_max": rng["max"],
    }


SORTABLE = {"date", "amount", "vendor", "category", "department", "co2e_kg"}
TXN_FIELDS = {"_id": 0, "txn_id": 1, "date": 1, "vendor": 1, "category": 1, "department": 1, "amount": 1,
              "description": 1, "invoice_no": 1, "co2e_kg": 1, "scope": 1, "travel_mode": 1, "distance_km": 1,
              "seats_purchased": 1, "seats_used": 1}


async def transactions(match: dict, q: str | None, sort: str, order: str, page: int, page_size: int) -> dict:
    if q:
        rx = {"$regex": re.escape(q.strip()[:80]), "$options": "i"}
        match = {**match, "$or": [{"vendor": rx}, {"description": rx}, {"invoice_no": rx}, {"txn_id": rx}]}
    sort_field = sort if sort in SORTABLE else "date"
    direction = 1 if order == "asc" else -1
    total = await db.transactions.count_documents(match)
    cursor = (db.transactions.find(match, TXN_FIELDS).sort([(sort_field, direction), ("txn_id", 1)])
              .skip((page - 1) * page_size).limit(page_size))
    items = await cursor.to_list(page_size)
    return {"items": items, "total": total, "page": page, "page_size": page_size,
            "pages": max(1, -(-total // page_size))}


def _sev(stake: float) -> str:
    if stake >= 75_000:
        return "critical"
    if stake >= 20_000:
        return "high"
    if stake >= 5_000:
        return "medium"
    return "low"


def _money(x: float) -> str:
    return f"${x:,.0f}"


async def detect_anomalies(dataset_id: str) -> int:
    found: list[dict] = []
    base = {"dataset_id": dataset_id}

    # 1. Vendor spend spikes: latest month vs trailing 3-month average
    vm = await db.transactions.aggregate([
        {"$match": base},
        {"$group": {"_id": {"v": "$vendor", "m": "$month"}, "s": {"$sum": "$amount"}, "c": {"$sum": "$co2e_kg"},
                    "cat": {"$first": "$category"}}},
    ], allowDiskUse=True).to_list(None)
    series: dict[str, dict[str, tuple]] = defaultdict(dict)
    all_months: set[str] = set()
    for row in vm:
        series[row["_id"]["v"]][row["_id"]["m"]] = (row["s"], row["c"], row["cat"])
        all_months.add(row["_id"]["m"])
    months = sorted(all_months)
    if len(months) >= 4:
        latest, prior = months[-1], months[-4:-1]
        for vendor, ms in series.items():
            if latest not in ms:
                continue
            cur, cur_c, cat = ms[latest]
            avg = sum(ms.get(m, (0, 0, ""))[0] for m in prior) / 3
            if avg <= 0:
                continue
            pct = (cur - avg) / avg
            excess = cur - avg
            if pct > SPIKE_THRESHOLD and excess > 3000:
                found.append({
                    "type": "vendor_spike", "title": f"{vendor} spend spiked {pct * 100:.0f}% in {latest}",
                    "vendor": vendor, "category": cat, "amount_at_stake": round(excess, 2),
                    "co2e_kg": round(cur_c * excess / cur, 2) if cur else 0,
                    "formula": "Spike % = (Spend[latest] − avg(Spend[latest−3..latest−1])) ÷ avg × 100; flag if > 25%",
                    "inputs": {"latest_month": latest, "latest_spend": _money(cur), "trailing_3m_avg": _money(avg),
                               "spike_pct": f"{pct * 100:.1f}%", "excess_spend": _money(excess)},
                    "evidence": [f"{m}: {_money(ms.get(m, (0,))[0])}" for m in prior + [latest]],
                })

    # 2. Duplicate payments: same vendor + invoice + amount
    dups = await db.transactions.aggregate([
        {"$match": {**base, "invoice_no": {"$nin": [None, ""]}}},
        {"$group": {"_id": {"v": "$vendor", "i": "$invoice_no", "a": "$amount"}, "n": {"$sum": 1},
                    "ids": {"$push": "$txn_id"}, "cat": {"$first": "$category"}, "c": {"$first": "$co2e_kg"}}},
        {"$match": {"n": {"$gt": 1}}},
    ], allowDiskUse=True).to_list(None)
    by_vendor: dict[str, list] = defaultdict(list)
    for d in dups:
        by_vendor[d["_id"]["v"]].append(d)
    for vendor, items in by_vendor.items():
        stake = sum(d["_id"]["a"] * (d["n"] - 1) for d in items)
        extra = sum(d["n"] - 1 for d in items)
        found.append({
            "type": "duplicate_payment", "title": f"{extra} duplicate payment(s) to {vendor}",
            "vendor": vendor, "category": items[0]["cat"], "amount_at_stake": round(stake, 2),
            "co2e_kg": round(sum(d["c"] * (d["n"] - 1) for d in items), 2),
            "formula": "Duplicate = same vendor + invoice no. + amount paid more than once; at stake = Σ amount × (count − 1)",
            "inputs": {"duplicate_groups": len(items), "extra_payments": extra, "recoverable": _money(stake)},
            "evidence": [f"{d['_id']['i']} · {_money(d['_id']['a'])} × {d['n']} ({', '.join(d['ids'][:3])})"
                         for d in items[:8]],
        })

    # 3. Unused SaaS seats (latest month per vendor)
    seats = await db.transactions.aggregate([
        {"$match": {**base, "seats_purchased": {"$gt": 0}}},
        {"$sort": {"date": -1}},
        {"$group": {"_id": "$vendor", "bought": {"$first": "$seats_purchased"}, "used": {"$first": "$seats_used"},
                    "amount": {"$first": "$amount"}, "month": {"$first": "$month"}, "c": {"$first": "$co2e_kg"}}},
    ]).to_list(None)
    for s in seats:
        bought, used = float(s["bought"] or 0), float(s["used"] or 0)
        if bought <= 0:
            continue
        util = used / bought
        if util < SEAT_UTIL_TARGET:
            per_seat = s["amount"] / bought
            unused = bought - used
            stake = unused * per_seat * 12
            found.append({
                "type": "unused_seats", "title": f"{s['_id']}: {unused:.0f} of {bought:.0f} seats unused ({util * 100:.0f}% utilised)",
                "vendor": s["_id"], "category": "SaaS", "amount_at_stake": round(stake, 2),
                "co2e_kg": round(s["c"] * (unused / bought) * 12, 2),
                "formula": "Annual waste = (seats purchased − seats used) × (monthly bill ÷ seats purchased) × 12; flag if utilisation < 80%",
                "inputs": {"month": s["month"], "seats_purchased": int(bought), "seats_used": int(used),
                           "utilisation": f"{util * 100:.1f}%", "cost_per_seat_month": f"${per_seat:,.2f}",
                           "annual_waste": _money(stake)},
                "evidence": [f"Monthly bill {_money(s['amount'])} for {bought:.0f} seats"],
            })

    # 4a. Policy: short-haul flights where rail is viable
    sh = await db.transactions.aggregate([
        {"$match": {**base, "travel_mode": "air", "distance_km": {"$lt": SHORT_HAUL_KM}}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "s": {"$sum": "$amount"}, "c": {"$sum": "$co2e_kg"},
                    "ids": {"$push": "$txn_id"}}},
    ]).to_list(1)
    if sh and sh[0]["n"] > 0:
        x = sh[0]
        saving = x["s"] * 0.45
        found.append({
            "type": "policy_breach", "title": f"{x['n']} short-haul flights (< {SHORT_HAUL_KM} km) where rail is viable",
            "vendor": "Airlines", "category": "Travel", "amount_at_stake": round(saving, 2),
            "co2e_kg": round(x["c"] * (1 - 0.035 / 0.158), 2),
            "formula": f"At stake = Σ short-haul air spend × 45% rail fare saving; CO₂ avoided = air kg × (1 − 0.035 ÷ 0.158)",
            "inputs": {"flights": x["n"], "air_spend": _money(x["s"]), "air_co2e_kg": f"{x['c']:,.0f}",
                       "threshold_km": SHORT_HAUL_KM},
            "evidence": [", ".join(x["ids"][:6])],
        })
    # 4b. Policy: single travel expenses above limit
    ol = await db.transactions.aggregate([
        {"$match": {**base, "category": "Travel", "amount": {"$gt": POLICY_TRAVEL_LIMIT}}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "s": {"$sum": "$amount"}, "c": {"$sum": "$co2e_kg"},
                    "ids": {"$push": "$txn_id"}}},
    ]).to_list(1)
    if ol and ol[0]["n"] > 0:
        x = ol[0]
        excess = x["s"] - x["n"] * POLICY_TRAVEL_LIMIT
        found.append({
            "type": "policy_breach", "title": f"{x['n']} travel expenses above the ${POLICY_TRAVEL_LIMIT:,.0f} policy limit",
            "vendor": "Various", "category": "Travel", "amount_at_stake": round(excess, 2),
            "co2e_kg": round(x["c"], 2),
            "formula": f"At stake = Σ (expense − ${POLICY_TRAVEL_LIMIT:,.0f}) for travel expenses over the limit",
            "inputs": {"expenses": x["n"], "total": _money(x["s"]), "excess_over_limit": _money(excess)},
            "evidence": [", ".join(x["ids"][:6])],
        })

    ts = now_iso()
    docs = [{**a, "id": new_id(), "dataset_id": dataset_id, "severity": _sev(a["amount_at_stake"]), "status": "open",
             "ai_explanation": None, "detected_at": ts} for a in found]
    await db.anomalies.delete_many({"dataset_id": dataset_id})  # recompute replaces this dataset's derived flags
    if docs:
        await db.anomalies.insert_many(docs)
    return len(docs)


async def last_12m(dataset_id: str, extra: dict | None = None) -> dict:
    """Spend/CO2 over the latest 12 months of data for a subset (scenario baselines)."""
    rng = await db.transactions.find_one({"dataset_id": dataset_id}, {"month": 1}, sort=[("date", -1)])
    if not rng:
        return {"spend": 0.0, "co2e_kg": 0.0, "count": 0}
    y, m = map(int, rng["month"].split("-"))
    y0, m0 = (y - 1, m + 1) if m < 12 else (y, 1)
    start = f"{y0:04d}-{m0:02d}"
    res = await db.transactions.aggregate([
        {"$match": {"dataset_id": dataset_id, "month": {"$gte": start}, **(extra or {})}},
        {"$group": {"_id": None, "s": {"$sum": "$amount"}, "c": {"$sum": "$co2e_kg"}, "n": {"$sum": 1}}},
    ]).to_list(1)
    if not res:
        return {"spend": 0.0, "co2e_kg": 0.0, "count": 0}
    return {"spend": round(res[0]["s"], 2), "co2e_kg": round(res[0]["c"], 2), "count": res[0]["n"]}


async def ai_context(dataset_id: str) -> str:
    """Compact, factual snapshot passed to the LLM. Every number here is computed, never generated."""
    d = await dashboard(dataset_id, build_match(dataset_id))
    an = await db.anomalies.find({"dataset_id": dataset_id}, {"_id": 0, "title": 1, "severity": 1, "amount_at_stake": 1,
                                                             "co2e_kg": 1, "type": 1}).sort("amount_at_stake", -1).to_list(15)
    lines = [
        f"Total spend: ${d['total_spend']:,.0f} across {d['transaction_count']:,} transactions, {d['vendor_count']} vendors.",
        f"Total carbon: {d['total_co2e_kg']:,.0f} kg CO2e; intensity {d['carbon_intensity_per_1k']} kg per $1k.",
        f"Latest month {d['latest_month']}: ${d['latest_month_spend']:,.0f}, MoM change {d['mom_change_pct']}%.",
        f"Cost per employee ({d['employees']} staff): ${d['cost_per_employee']:,.0f} over the period.",
        f"Open anomalies: {d['open_anomalies']} with ${d['amount_at_stake']:,.0f} at stake.",
        f"Approved savings target ${d['savings_target']:,.0f}, achieved ${d['savings_achieved']:,.0f}.",
        "Spend by category: " + "; ".join(f"{c['name']} ${c['spend']:,.0f} ({c['share']}%, {c['co2e_kg']:,.0f} kg)" for c in d["by_category"]),
        "Spend by department: " + "; ".join(f"{c['name']} ${c['spend']:,.0f}" for c in d["by_department"]),
        "Carbon by scope: " + "; ".join(f"{c['name']} {c['co2e_kg']:,.0f} kg" for c in d["by_scope"]),
        "Top vendors: " + "; ".join(f"{v['name']} ({v['category']}) ${v['spend']:,.0f}, {v['co2e_kg']:,.0f} kg" for v in d["top_vendors"][:12]),
        "Monthly spend (last 6): " + "; ".join(f"{m['month']} ${m['spend']:,.0f}" for m in d["by_month"][-6:]),
        "Anomalies: " + "; ".join(f"[{a['severity']}] {a['title']} — ${a['amount_at_stake']:,.0f} at stake" for a in an),
    ]
    return "\n".join(lines)
