"""Transparent carbon factors (kg CO2e). Spend-based EEIO-style factors per $ unless activity data exists."""

SPEND_FACTORS = {  # kg CO2e per USD
    "Cloud": 0.25, "SaaS": 0.08, "Travel": 0.45, "Marketing": 0.12, "Energy": 0.9,
    "Hardware": 0.45, "Professional Services": 0.10, "Facilities": 0.20, "Logistics": 0.85,
    "Other": 0.20,
}
ACTIVITY_FACTORS = {
    "air_km": 0.158,   # kg CO2e per passenger-km (short/medium haul avg incl. RF)
    "rail_km": 0.035,
    "car_km": 0.17,
    "grid_kwh": 0.385,
    "diesel_usd": 2.1,  # fleet diesel ~ 2.68 kg/L at ~$1.28/L
}


def compute_co2e(row: dict) -> float:
    mode = row.get("travel_mode")
    km = row.get("distance_km")
    if mode and km:
        f = {"air": "air_km", "rail": "rail_km", "car": "car_km"}.get(str(mode).lower())
        if f:
            return round(float(km) * ACTIVITY_FACTORS[f], 2)
    if row.get("kwh"):
        return round(float(row["kwh"]) * ACTIVITY_FACTORS["grid_kwh"], 2)
    if "fuel" in str(row.get("vendor", "")).lower() or "diesel" in str(row.get("description", "")).lower():
        return round(float(row["amount"]) * ACTIVITY_FACTORS["diesel_usd"], 2)
    factor = SPEND_FACTORS.get(row.get("category") or "Other", SPEND_FACTORS["Other"])
    return round(max(float(row["amount"]), 0) * factor, 2)


def scope_for(row: dict) -> str:
    if row.get("kwh"):
        return "Scope 2"
    if "fuel" in str(row.get("vendor", "")).lower() or "diesel" in str(row.get("description", "")).lower():
        return "Scope 1"
    return "Scope 3"
