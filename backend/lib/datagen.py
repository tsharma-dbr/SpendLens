"""Synthetic "Northwind Group" spend generator with planted, detectable issues.

Deterministic for a given seed so demos are repeatable. Rows follow the canonical
transaction schema used by ingestion (see lib/ingest.py CANONICAL).
"""

import random
from datetime import date, timedelta

from lib.carbon import compute_co2e, scope_for
from lib.dates import today_iso

EMPLOYEES = 1250
DEPARTMENTS = ["Engineering", "Marketing", "Sales", "Operations", "Finance", "HR", "IT", "Facilities"]

# category -> (weight, [(vendor, weight)], [(department, weight)], (mu, sigma) lognormal amount)
CATALOG: dict[str, tuple] = {
    "Cloud": (10, [("AWS", 6), ("Microsoft Azure", 3), ("Google Cloud", 2)],
              [("Engineering", 7), ("IT", 3)], (7.6, 0.9)),
    "SaaS": (14, [("HubSpot", 2), ("Notion", 1), ("Miro", 1), ("DocuSign", 1), ("Workday", 1), ("Okta", 1)],
             [("IT", 3), ("Marketing", 2), ("Sales", 2), ("HR", 1), ("Engineering", 2)], (6.2, 0.8)),
    "Travel": (22, [("Delta Air Lines", 4), ("United Airlines", 3), ("Amtrak", 2), ("Marriott", 3),
                    ("Hilton", 2), ("Uber", 3), ("Hertz", 1)],
               [("Sales", 5), ("Marketing", 2), ("Operations", 2), ("Engineering", 1), ("Finance", 1)], (6.0, 0.9)),
    "Marketing": (9, [("Google Ads", 4), ("Meta Ads", 3), ("LinkedIn Ads", 2), ("WPP Agency", 1)],
                  [("Marketing", 9), ("Sales", 1)], (8.0, 0.8)),
    "Energy": (6, [("Pacific Gas & Electric", 4), ("ConEdison", 3), ("Shell Fleet Fuel", 2)],
               [("Facilities", 8), ("Operations", 2)], (7.1, 0.5)),
    "Hardware": (8, [("Dell Technologies", 4), ("Apple", 3), ("Lenovo", 2)],
                 [("IT", 6), ("Engineering", 3)], (7.4, 0.9)),
    "Professional Services": (7, [("Deloitte", 3), ("Accenture", 3), ("KPMG", 2), ("Baker McKenzie", 1)],
                              [("Finance", 4), ("Operations", 2), ("HR", 1), ("IT", 1)], (8.1, 0.8)),
    "Facilities": (12, [("CBRE", 3), ("ISS Facility Services", 3), ("Office Depot", 4), ("Aramark", 2)],
                   [("Facilities", 8), ("Operations", 2)], (6.4, 0.9)),
    "Logistics": (12, [("FedEx", 4), ("UPS", 4), ("DHL", 3)],
                  [("Operations", 8), ("Sales", 1)], (6.3, 0.8)),
}

# SaaS subscriptions billed monthly per seat: vendor -> (seats purchased, seats used, $/seat/month, dept)
SUBSCRIPTIONS = {
    "Salesforce": (220, 128, 165, "Sales"),
    "Zoom": (900, 410, 15, "IT"),
    "Adobe Creative Cloud": (150, 62, 85, "Marketing"),
    "Slack": (1250, 1188, 12.5, "IT"),
    "Atlassian": (400, 372, 16, "Engineering"),
    "Figma": (80, 31, 45, "Engineering"),
}

ROUTES_SHORT = [("SFO-LAX", 543), ("NYC-BOS", 300), ("NYC-WAS", 330), ("SEA-PDX", 230), ("CHI-DET", 380)]
ROUTES_LONG = [("NYC-SFO", 4150), ("CHI-LAX", 2800), ("NYC-LON", 5570), ("SFO-TYO", 8270), ("BOS-MIA", 2020)]


def _months(n: int) -> list[date]:
    today = date.fromisoformat(today_iso())
    first = date(today.year, today.month, 1)
    out = []
    y, m = first.year, first.month
    for _ in range(n):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        out.append(date(y, m, 1))
    return list(reversed(out))


def _pick(rng: random.Random, pairs):
    return rng.choices([p[0] for p in pairs], weights=[p[1] for p in pairs], k=1)[0]


def _days_in(month: date) -> int:
    nxt = date(month.year + (month.month // 12), month.month % 12 + 1, 1)
    return (nxt - month).days


def generate(rows: int = 50_000, months: int = 24, seed: int = 42) -> list[dict]:
    rng = random.Random(seed)
    month_list = _months(months)
    cats = list(CATALOG.keys())
    cat_w = [CATALOG[c][0] for c in cats]
    per_month = max(1, (rows - len(SUBSCRIPTIONS) * months) // months)
    out: list[dict] = []
    seq = 0

    def add(d: date, vendor, category, dept, amount, desc, **extra):
        nonlocal seq
        seq += 1
        row = {
            "txn_id": f"TX-{seq:07d}",
            "date": d.isoformat(),
            "vendor": vendor,
            "category": category,
            "department": dept,
            "amount": round(amount, 2),
            "description": desc,
            "invoice_no": f"INV-{seed % 100:02d}{seq:07d}",
            "seats_purchased": extra.get("seats_purchased"),
            "seats_used": extra.get("seats_used"),
            "travel_mode": extra.get("travel_mode"),
            "distance_km": extra.get("distance_km"),
            "kwh": extra.get("kwh"),
        }
        row["co2e_kg"] = compute_co2e(row)
        row["scope"] = scope_for(row)
        out.append(row)
        return row

    growth_total = len(month_list)
    for mi, month in enumerate(month_list):
        growth = 1 + 0.12 * (mi / growth_total)  # gentle business growth
        season = 1.08 if month.month in (11, 12) else (0.94 if month.month in (7, 8) else 1.0)
        days = _days_in(month)
        # monthly SaaS subscriptions (planted unused seats)
        for vendor, (bought, used, price, dept) in SUBSCRIPTIONS.items():
            jitter = rng.randint(-3, 3)
            add(month + timedelta(days=0), vendor, "SaaS", dept, bought * price,
                f"{vendor} subscription - {bought} seats", seats_purchased=bought,
                seats_used=max(0, used + jitter))
        for _ in range(per_month):
            cat = rng.choices(cats, weights=cat_w, k=1)[0]
            _, vendors, depts, (mu, sigma) = CATALOG[cat]
            vendor = _pick(rng, vendors)
            dept = _pick(rng, depts)
            d = month + timedelta(days=rng.randrange(days))
            amount = rng.lognormvariate(mu, sigma) * growth * season
            extra: dict = {}
            desc = f"{cat} purchase"
            if cat == "Cloud":
                desc = rng.choice(["Compute instances", "Object storage", "Data transfer", "Managed database"])
                if vendor == "AWS" and mi >= len(month_list) - 2:
                    amount *= 1.75  # planted spike: last two months
            elif cat == "Travel":
                if vendor in ("Delta Air Lines", "United Airlines"):
                    short = rng.random() < 0.22
                    route, km = rng.choice(ROUTES_SHORT if short else ROUTES_LONG)
                    extra = {"travel_mode": "air", "distance_km": km}
                    amount = km * rng.uniform(0.35, 0.6) + 120
                    if rng.random() < 0.04:
                        amount = rng.uniform(5200, 9800)  # planted policy breach: over limit
                    desc = f"Flight {route}"
                elif vendor == "Amtrak":
                    route, km = rng.choice(ROUTES_SHORT)
                    extra = {"travel_mode": "rail", "distance_km": km}
                    amount = km * rng.uniform(0.15, 0.3) + 20
                    desc = f"Rail {route}"
                elif vendor in ("Uber", "Hertz"):
                    km = rng.randint(10, 160)
                    extra = {"travel_mode": "car", "distance_km": km}
                    amount = km * rng.uniform(1.2, 2.4) + 8
                    desc = "Ground transport"
                else:
                    amount = rng.uniform(140, 420) * rng.randint(1, 4)
                    desc = "Hotel stay"
            elif cat == "Energy":
                if vendor == "Shell Fleet Fuel":
                    desc = "Fleet diesel"
                else:
                    kwh = round(amount / rng.uniform(0.14, 0.2))
                    extra = {"kwh": kwh}
                    desc = f"Electricity {kwh:,} kWh"
            add(d, vendor, cat, dept, amount, desc, **extra)

    # planted duplicate payments (same vendor, invoice and amount within 0-3 days)
    candidates = [r for r in out if r["category"] in ("Professional Services", "Hardware", "Facilities") and r["amount"] > 800]
    for src in rng.sample(candidates, min(38, len(candidates))):
        d = date.fromisoformat(src["date"]) + timedelta(days=rng.randint(0, 3))
        seq += 1
        dup = dict(src, txn_id=f"TX-{seq:07d}", date=d.isoformat())
        out.append(dup)

    out.sort(key=lambda r: r["date"])
    return out
