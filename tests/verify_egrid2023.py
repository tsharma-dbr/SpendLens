"""Check the web extract against EPA eGRID2023 Table 1, Revision 2."""
import csv
import hashlib
import json
import sqlite3
from decimal import Decimal
from pathlib import Path


def verify():
    root = Path(__file__).resolve().parents[1]
    data = root / "frontend/src/data"
    with (data / "eGRID2023_US_Subregion_CO2e_Factors.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 28 and all(all(r.values()) for r in rows)
    assert [r["egrid_code"] for r in rows if r["region_type"] == "national"] == ["US"]
    assert sum(r["region_type"] == "subregion" for r in rows) == 27
    rates = {r["egrid_code"]: Decimal(r["co2e_lb_per_mwh"]) for r in rows}
    assert len(rates) == 28
    canonical = "".join(f"{code},{rate:.1f}\n" for code, rate in sorted(rates.items()))
    assert hashlib.sha256(canonical.encode()).hexdigest() == "e43537186909383dac5b0a0619b633e95af5255f38dbbefe3c307b9673f8357b", "EPA Table 1 rate mismatch"
    for row in rows:
        assert row["data_year"] == "2023"
        precise = rates[row["egrid_code"]] * Decimal("0.00045359237")
        assert abs(precise - Decimal(row["co2e_kg_per_kwh"])) <= Decimal("0.0000000005")
    display = json.loads((data / "egrid2023.json").read_text(encoding="utf-8"))
    assert display == [{"code": r["egrid_code"], "name": r["region_name"], "lbPerMwh": float(r["co2e_lb_per_mwh"])} for r in rows]
    database = root / "datasets/reference_data/SpendLens_EPA_eGRID2023_Reference.sqlite"
    if database.exists():
        with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True) as db:
            table = dict(db.execute("SELECT egrid_code, co2e_lb_per_mwh FROM egrid_subregion_factors"))
        assert table == {k: float(v) for k, v in rates.items()}
        print("Packaged SQLite rates match.")
    print("28 EPA rates, classifications, units and web records passed.")


if __name__ == "__main__":
    verify()
