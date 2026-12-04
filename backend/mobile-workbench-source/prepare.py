"""Build the self-contained app resource from the verified capstone archive."""
import argparse
import base64
import csv
import hashlib
import io
import json
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("archive", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
prefix = "Tridip_Sharma_2414517108/Project Files/source/SpendLens-main/datasets/"
with ZipFile(args.archive) as archive:
    def read(name):
        return csv.DictReader(io.StringIO(archive.read(prefix + name).decode("utf-8-sig")))
    groups = defaultdict(lambda: [0, 0, 0])
    for row in read("Northwind_Group_sample_50030_rows.csv"):
        totals = groups[row["month"], row["category"], row["vendor"]]
        totals[0] += 1
        totals[1] += int(Decimal(row["amount"]) * 100)
        totals[2] += int(Decimal(row["co2e_kg"]) * 100)
    model = dict(groups=[[*key, *value] for key, value in sorted(groups.items())],
                 alerts=list(read("Northwind_detected_anomalies.csv")),
                 regions=list(read("reference_data/eGRID2023_US_Subregion_CO2e_Factors.csv")))
html = (here / "index.template.html").read_text(encoding="utf-8")
for key, filename in [("ANALYTICS","analytics.js"), ("UI","ui.js")]:
    script = (here / filename).read_text(encoding="utf-8")
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    html = html.replace(key + "_HASH", digest).replace(key + "_HERE", script)
html = html.replace("DATA_HERE", json.dumps(model, separators=(",", ":")).replace("<", "\\u003c"))
args.output.write_bytes(html.encode("utf-8"))
